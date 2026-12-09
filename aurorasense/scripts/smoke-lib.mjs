// Pure helpers for scripts/smoke.mjs, kept separate so they can be unit tested without a browser.

/** True when a request URL stays on this machine (or is an inline data, blob or about URL). */
export function isLocalUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (['data:', 'blob:', 'about:'].includes(parsed.protocol)) return true;
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return false;
  return ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
}

/**
 * True when a browser console message is a real problem for the smoke run:
 * any console error, plus any message about a Content Security Policy block.
 */
export function isProblemMessage(type, text) {
  if (type === 'error') return true;
  return /content security policy/i.test(text);
}

/** The environment the throwaway production server runs with. Payments and narration stay off. */
export function smokeServerEnv(base, { port, dataDir, secret }) {
  return {
    ...base,
    NODE_ENV: 'production',
    PORT: String(port),
    CLIENT_ORIGIN: `http://localhost:${port}`,
    DATABASE_URL: `${dataDir}/smoke.db`,
    JWT_SECRET: secret,
    // Empty values win over any server/.env file, so the run never reaches Stripe or OpenAI.
    STRIPE_SECRET_KEY: '',
    STRIPE_WEBHOOK_SECRET: '',
    OPENAI_API_KEY: '',
  };
}

/** A small CSV with a label, a number and a category column. */
export const SMOKE_CSV = 'city,sales,region\nMuscat,120,North\nSalalah,95,South\nSohar,80,North\nNizwa,60,Interior\nSur,45,East\n';

/** WCAG rule sets the accessibility pass checks (levels A and AA, up to 2.2). */
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Turns axe-core violations into one readable line each: rule, impact, how many elements,
 * and the first element's selector.
 */
export function axeProblems(label, violations) {
  return (violations || []).map((v) => {
    const nodes = v.nodes || [];
    const first = nodes[0]?.target?.join(' ') || 'unknown element';
    return `accessibility on ${label}: ${v.id} (${v.impact || 'unknown'}) on ${nodes.length} element(s), first ${first}: ${v.help}`;
  });
}
