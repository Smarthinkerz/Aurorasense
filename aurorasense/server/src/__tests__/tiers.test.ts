import { describe, expect, it } from 'vitest';
import { TIERS, environmentAllowed, tierSpec, uploadLimitMessage, uploadsRemaining } from '../services/tiers.js';

describe('tier rules', () => {
  it('treats an unknown or missing tier as Free', () => {
    expect(tierSpec('platinum')).toBe(TIERS.free);
    expect(tierSpec('')).toBe(TIERS.free);
    expect(tierSpec('pro')).toBe(TIERS.pro);
  });

  it('limits Free to its listed environments and opens all of them on paid tiers', () => {
    expect(environmentAllowed('free', 'datascape')).toBe(true);
    expect(environmentAllowed('free', 'aurora')).toBe(false);
    expect(environmentAllowed('unknown', 'aurora')).toBe(false);
    expect(environmentAllowed('pro', 'aurora')).toBe(true);
    expect(environmentAllowed('enterprise', 'anything')).toBe(true);
  });

  it('reports unlimited uploads as null on paid tiers', () => {
    expect(uploadsRemaining('no-such-user', 'pro')).toBeNull();
    expect(uploadsRemaining('no-such-user', 'enterprise')).toBeNull();
    expect(uploadsRemaining('no-such-user', 'free')).toBe(TIERS.free.uploadsPerMonth);
  });

  it('words the quota message for a single upload', () => {
    const original = TIERS.free.uploadsPerMonth;
    TIERS.free.uploadsPerMonth = 1;
    try {
      expect(uploadLimitMessage('free')).toBe(
        'You have used your 1 free upload this month. Upgrade to Pro for unlimited uploads.',
      );
    } finally {
      TIERS.free.uploadsPerMonth = original;
    }
  });
});
