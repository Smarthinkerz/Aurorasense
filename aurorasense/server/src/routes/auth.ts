import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { exportForUser, users, profiles } from '../db.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { handleAsync } from '../middleware/async.js';

export const authRouter = Router();

// Every message here is shown to customers as is, so each rule names its own wording.
const credentials = z.object({
  email: z.string({ error: 'Enter your email address.' }).trim().email('Enter a valid email address.'),
  password: z.string({ error: 'Enter your password.' }).min(8, 'Password needs at least 8 characters.'),
  name: z
    .string({ error: 'Enter your name as text.' })
    .trim()
    .max(80, 'Keep your name to 80 characters or fewer.')
    .optional(),
});

authRouter.post('/register', handleAsync(async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { email, password, name } = parsed.data;

  if (users.findByEmail(email.toLowerCase())) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = users.create({
    email: email.toLowerCase(),
    passwordHash,
    name: name || email.split('@')[0],
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

authRouter.post('/login', handleAsync(async (req, res) => {
  const parsed = credentials.pick({ email: true, password: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const user = users.findByEmail(parsed.data.email.toLowerCase());
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  // Tells the client whether the cognitive quiz was taken, so the Studio can offer it.
  const hasProfile = !!profiles.findByUserId(user.id);
  res.json({ token: signToken(user), user: publicUser(user), hasProfile });
}));

authRouter.get('/me', requireAuth, (req, res) => {
  const user = users.findById(req.user!.id);
  if (!user) return res.status(404).json({ error: 'Account not found.' });
  const profile = profiles.findByUserId(user.id);
  res.json({
    user: publicUser(user),
    profile: profile
      ? { learningStyle: profile.learningStyle, traits: JSON.parse(profile.traits) }
      : null,
  });
});

const passwordChange = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z
    .string()
    .min(8, 'New password needs at least 8 characters.')
    .max(200, 'New password can be at most 200 characters.'),
});

authRouter.post('/password', requireAuth, handleAsync(async (req, res) => {
  const parsed = passwordChange.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { currentPassword, newPassword } = parsed.data;

  const user = users.findById(req.user!.id);
  if (!user) return res.status(404).json({ error: 'Account not found.' });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return res.status(401).json({ error: 'Current password is incorrect.', code: 'WRONG_PASSWORD' });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ error: 'Choose a new password that differs from the current one.' });
  }
  users.setPassword(user.id, await bcrypt.hash(newPassword, 12));
  // Older tokens stop working now; this session continues with a fresh one.
  res.json({ ok: true, token: signToken(users.findById(user.id)!) });
}));

// Lets a signed in user download a copy of everything stored about them.
authRouter.get('/export', requireAuth, (req, res) => {
  const data = exportForUser(req.user!.id);
  if (!data) return res.status(404).json({ error: 'Account not found.' });
  const day = data.exportedAt.slice(0, 10);
  res.setHeader('Content-Disposition', `attachment; filename="aurorasense-export-${day}.json"`);
  res.setHeader('Cache-Control', 'no-store');
  res.json(data);
});

const accountDeletion = z.object({
  password: z.string({ error: 'Enter your password to confirm.' }).min(1, 'Enter your password to confirm.'),
});

authRouter.delete('/account', requireAuth, handleAsync(async (req, res) => {
  const parsed = accountDeletion.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const user = users.findById(req.user!.id);
  if (!user) return res.status(404).json({ error: 'Account not found.' });
  if (!(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return res.status(401).json({ error: 'Password is incorrect.', code: 'WRONG_PASSWORD' });
  }
  // Deleting the row would leave a paid subscription billing with no account
  // behind it, so paid accounts are held until the subscription is canceled.
  if (user.stripeSubId) {
    return res.status(409).json({
      error: 'Your paid subscription is still active. Cancel it first, then delete your account.',
      code: 'SUBSCRIPTION_ACTIVE',
    });
  }
  users.deleteWithData(user.id);
  res.json({ ok: true });
}));

function publicUser(u: { id: string; email: string; name: string; tier: string }) {
  return { id: u.id, email: u.email, name: u.name, tier: u.tier };
}
