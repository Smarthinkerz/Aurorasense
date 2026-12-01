import { datasets, events, UPLOAD_EVENT } from '../db.js';

export type Tier = 'free' | 'pro' | 'enterprise';

export interface TierSpec {
  name: Tier;
  label: string;
  monthlyPriceUsd: number;
  uploadsPerMonth: number | null; // null = unlimited
  environments: string[] | 'all';
  realtime: boolean;
  export4k: boolean;
  collaboration: boolean;
  apiAccess: boolean;
}

export const TIERS: Record<Tier, TierSpec> = {
  free: {
    name: 'free',
    label: 'Free',
    monthlyPriceUsd: 0,
    uploadsPerMonth: 3,
    environments: ['datascape', 'geometric'],
    realtime: false,
    export4k: false,
    collaboration: false,
    apiAccess: false,
  },
  pro: {
    name: 'pro',
    label: 'Pro',
    monthlyPriceUsd: 49,
    uploadsPerMonth: null,
    environments: 'all',
    realtime: true,
    export4k: true,
    collaboration: false,
    apiAccess: false,
  },
  enterprise: {
    name: 'enterprise',
    label: 'Enterprise',
    monthlyPriceUsd: 299,
    uploadsPerMonth: null,
    environments: 'all',
    realtime: true,
    export4k: true,
    collaboration: true,
    apiAccess: true,
  },
};

export function tierSpec(tier: string): TierSpec {
  return TIERS[(tier as Tier) in TIERS ? (tier as Tier) : 'free'];
}

export function environmentAllowed(tier: string, environment: string): boolean {
  const spec = tierSpec(tier);
  return spec.environments === 'all' || spec.environments.includes(environment);
}

export function uploadsRemaining(userId: string, tier: string): number | null {
  const spec = tierSpec(tier);
  if (spec.uploadsPerMonth === null) return null;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const iso = monthStart.toISOString().slice(0, 19).replace('T', ' ');
  // Uploads are logged as events so deleting a dataset does not hand back a
  // free upload. Datasets created before the log existed still count.
  const used = Math.max(datasets.countSince(userId, iso), events.countTypeSince(userId, UPLOAD_EVENT, iso));
  return Math.max(0, spec.uploadsPerMonth - used);
}

/** Message shown when a tier's monthly upload quota is used up, built from the tier spec. */
export function uploadLimitMessage(tier: string): string {
  const limit = tierSpec(tier).uploadsPerMonth ?? 0;
  const used = limit === 1 ? 'your 1 free upload' : `all ${limit} free uploads`;
  return `You have used ${used} this month. Upgrade to Pro for unlimited uploads.`;
}
