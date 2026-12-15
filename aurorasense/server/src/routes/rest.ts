import { Router, raw } from 'express';
import rateLimit from 'express-rate-limit';
import Stripe from 'stripe';
import { z } from 'zod';
import { SYSTEM_EVENT_PREFIX, datasets, events, mappings, profiles, users } from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { handleAsync } from '../middleware/async.js';
import {
  ENVIRONMENTS,
  defaultTraits,
  generateMapping,
  narrate,
  traitsFromAnswers,
  type Environment,
} from '../services/synesthesia.js';
import { TIERS, environmentAllowed, tierSpec } from '../services/tiers.js';

/* ------------------------------ Mappings ------------------------------ */

export const mappingsRouter = Router();
mappingsRouter.use(requireAuth);

mappingsRouter.get('/environments', (req, res) => {
  const spec = tierSpec(req.user!.tier);
  res.json({
    environments: ENVIRONMENTS.map((e) => ({
      ...e,
      available: spec.environments === 'all' || spec.environments.includes(e.id),
    })),
  });
});

/** Scene generations allowed per account per minute. Each one may call the paid narration service and stores a row. */
export const MAPPINGS_PER_MINUTE = 20;
export const MAPPING_RATE_MESSAGE = 'You are generating scenes very quickly. Wait a minute and try again.';

// Keyed by account (requireAuth ran above), so one account cannot spread the load across addresses.
const generateLimiter = rateLimit({
  windowMs: 60_000,
  max: MAPPINGS_PER_MINUTE,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user!.id}`,
  message: { error: MAPPING_RATE_MESSAGE, code: 'RATE_LIMIT' },
});

mappingsRouter.post('/generate', generateLimiter, handleAsync(async (req, res) => {
  const body = z
    .object({
      datasetId: z.string({ error: 'Choose a dataset first.' }).min(1, 'Choose a dataset first.'),
      environment: z.enum(['datascape', 'neuralweb', 'ocean', 'cosmic', 'geometric'], {
        error: 'Choose one of the listed environments.',
      }),
    })
    .safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });
  const { datasetId, environment } = body.data;

  if (!environmentAllowed(req.user!.tier, environment)) {
    return res.status(402).json({
      error: `That environment is available on Pro. Free includes DataScape and Abstract Geometric.`,
      code: 'TIER',
    });
  }

  const dataset = datasets.findForUser(datasetId, req.user!.id);
  if (!dataset) return res.status(404).json({ error: 'Dataset not found.' });

  const profile = profiles.findByUserId(req.user!.id);
  const traits = profile ? { ...defaultTraits(), ...JSON.parse(profile.traits) } : defaultTraits();

  const mapping = generateMapping({
    environment: environment as Environment,
    columns: JSON.parse(dataset.columns),
    rows: JSON.parse(dataset.rows),
    traits,
    datasetId: dataset.id,
    userId: req.user!.id,
  });
  mapping.narrative = await narrate(mapping, dataset.name);

  const saved = mappings.create({ datasetId: dataset.id, environment, config: JSON.stringify(mapping) });
  res.json({ mappingId: saved.id, mapping });
}));

/* ------------------------------ Profile ------------------------------- */

export const profileRouter = Router();
profileRouter.use(requireAuth);

profileRouter.get('/', (req, res) => {
  const profile = profiles.findByUserId(req.user!.id);
  if (!profile) return res.json({ profile: null });
  res.json({
    profile: {
      learningStyle: profile.learningStyle,
      traits: JSON.parse(profile.traits),
      answers: JSON.parse(profile.answers),
    },
  });
});

profileRouter.put('/', (req, res) => {
  const body = z.object({ answers: z.array(z.number().int().min(0).max(3)).min(1).max(30) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Your quiz answers could not be saved. Answer the questions again.' });

  const traits = traitsFromAnswers(body.data.answers);
  const profile = profiles.upsert(req.user!.id, {
    learningStyle: traits.learningStyle,
    answers: JSON.stringify(body.data.answers),
    traits: JSON.stringify(traits),
  });
  res.json({ profile: { learningStyle: profile.learningStyle, traits } });
});

/* ------------------------------ Billing ------------------------------- */

export const billingRouter = Router();

const stripe = config.stripeSecretKey ? new Stripe(config.stripeSecretKey) : null;

billingRouter.get('/tiers', (_req, res) => {
  res.json({ tiers: Object.values(TIERS), paymentsEnabled: !!stripe });
});

billingRouter.post('/checkout', requireAuth, async (req, res) => {
  const body = z.object({ tier: z.enum(['pro', 'enterprise']) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Choose the Pro or Enterprise plan.' });

  if (!stripe) {
    return res.status(503).json({
      error: 'Payments are not configured yet. Set STRIPE_SECRET_KEY and price IDs to enable checkout.',
      code: 'PAYMENTS_DISABLED',
    });
  }
  const priceId = body.data.tier === 'pro' ? config.stripePriceIdPro : config.stripePriceIdEnterprise;
  if (!priceId) return res.status(503).json({ error: `Stripe price ID for ${body.data.tier} is not configured.` });

  const user = users.findById(req.user!.id)!;
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: user.email,
    client_reference_id: user.id,
    metadata: { userId: user.id, tier: body.data.tier },
    success_url: `${config.clientOrigin}/studio?upgraded=1`,
    cancel_url: `${config.clientOrigin}/studio?upgraded=0`,
  });
  res.json({ url: session.url });
});

// Stripe webhook — mounted with raw body in app.ts
export async function stripeWebhookHandler(
  rawBody: Buffer,
  signature: string | undefined,
): Promise<{ status: number; body: unknown }> {
  if (!stripe || !config.stripeWebhookSecret) return { status: 503, body: { error: 'Payments not configured.' } };
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature || '', config.stripeWebhookSecret);
  } catch {
    return { status: 400, body: { error: 'Invalid webhook signature.' } };
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.userId || session.client_reference_id;
    const tier = session.metadata?.tier === 'enterprise' ? 'enterprise' : 'pro';
    if (userId) {
      users.setSubscription(userId, {
        tier,
        stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
        stripeSubId: typeof session.subscription === 'string' ? session.subscription : undefined,
      });
    }
  }
  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;
    users.downgradeByStripeSub(sub.id);
  }
  return { status: 200, body: { received: true } };
}

export const rawBodyParser = raw({ type: 'application/json' });

/* ----------------------------- Analytics ------------------------------ */

export const analyticsRouter = Router();

/** Analytics events are small UI signals; cap them so the table cannot be used as bulk storage. */
const MAX_EVENT_PAYLOAD_CHARS = 4096;
analyticsRouter.use(requireAuth);

analyticsRouter.post('/events', (req, res) => {
  const body = z
    .object({ type: z.string().min(1).max(64), payload: z.record(z.string(), z.unknown()).optional() })
    .safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Event needs a type.' });
  if (body.data.type.startsWith(SYSTEM_EVENT_PREFIX)) {
    return res.status(400).json({ error: 'That event type is reserved.' });
  }
  const payload = JSON.stringify(body.data.payload ?? {});
  if (payload.length > MAX_EVENT_PAYLOAD_CHARS) {
    return res.status(413).json({ error: 'Event payload is too large.' });
  }
  events.create({ userId: req.user!.id, type: body.data.type, payload });
  res.status(201).json({ recorded: true });
});

analyticsRouter.get('/summary', (req, res) => {
  res.json({
    datasets: datasets.countByUser(req.user!.id),
    events: events.summaryByUser(req.user!.id),
  });
});
