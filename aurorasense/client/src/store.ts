import { create } from 'zustand';
import { api, tokenStore } from './lib/api';
import type { DatasetSummary, EnvironmentId, EnvironmentInfo, SynestheticMapping, TierSpec, User } from './types';

interface AuthState {
  user: User | null;
  hasProfile: boolean;
  ready: boolean;
  setSession: (token: string, user: User, hasProfile?: boolean) => void;
  setProfileDone: () => void;
  loadSession: () => Promise<void>;
  logout: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  hasProfile: false,
  ready: false,
  setSession: (token, user, hasProfile = false) => {
    tokenStore.set(token);
    set({ user, hasProfile });
  },
  setProfileDone: () => set({ hasProfile: true }),
  loadSession: async () => {
    if (!tokenStore.get()) {
      set({ ready: true });
      return;
    }
    try {
      const res = await api.get('/auth/me');
      set({ user: res.user, hasProfile: !!res.profile, ready: true });
    } catch {
      tokenStore.clear();
      set({ user: null, ready: true });
    }
  },
  logout: () => {
    tokenStore.clear();
    set({ user: null, hasProfile: false });
  },
}));

interface StudioState {
  datasets: DatasetSummary[];
  uploadsRemaining: number | null;
  tier: TierSpec | null;
  environments: EnvironmentInfo[];
  activeDatasetId: string | null;
  activeEnvironment: EnvironmentId;
  mapping: SynestheticMapping | null;
  generating: boolean;
  error: string | null;
  liveTick: { at: number; values: Record<string, number> } | null;
  selectedPoint: number | null;

  loadDatasets: () => Promise<void>;
  loadEnvironments: () => Promise<void>;
  selectDataset: (id: string | null) => void;
  selectEnvironment: (env: EnvironmentId) => void;
  generate: () => Promise<void>;
  removeDataset: (id: string) => Promise<void>;
  setLiveTick: (tick: { at: number; values: Record<string, number> }) => void;
  setSelectedPoint: (id: number | null) => void;
  setError: (e: string | null) => void;
}

export const useStudio = create<StudioState>((set, get) => ({
  datasets: [],
  uploadsRemaining: null,
  tier: null,
  environments: [],
  activeDatasetId: null,
  activeEnvironment: 'datascape',
  mapping: null,
  generating: false,
  error: null,
  liveTick: null,
  selectedPoint: null,

  loadDatasets: async () => {
    const res = await api.get('/datasets');
    set({ datasets: res.datasets, uploadsRemaining: res.uploadsRemaining, tier: res.tier });
    if (!get().activeDatasetId && res.datasets[0]) set({ activeDatasetId: res.datasets[0].id });
  },
  loadEnvironments: async () => {
    const res = await api.get('/mappings/environments');
    set({ environments: res.environments });
  },
  selectDataset: (id) => set({ activeDatasetId: id, mapping: null, selectedPoint: null }),
  selectEnvironment: (env) => set({ activeEnvironment: env }),
  generate: async () => {
    const { activeDatasetId, activeEnvironment } = get();
    if (!activeDatasetId) return;
    set({ generating: true, error: null, selectedPoint: null });
    try {
      const res = await api.post('/mappings/generate', {
        datasetId: activeDatasetId,
        environment: activeEnvironment,
      });
      set({ mapping: res.mapping });
      void api.post('/analytics/events', { type: 'scene_view', payload: { environment: activeEnvironment } });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Could not generate the scene.' });
    } finally {
      set({ generating: false });
    }
  },
  removeDataset: async (id) => {
    await api.del(`/datasets/${id}`);
    const remaining = get().datasets.filter((d) => d.id !== id);
    set({
      datasets: remaining,
      activeDatasetId: get().activeDatasetId === id ? (remaining[0]?.id ?? null) : get().activeDatasetId,
      mapping: get().activeDatasetId === id ? null : get().mapping,
    });
  },
  setLiveTick: (tick) => set({ liveTick: tick }),
  setSelectedPoint: (id) => set({ selectedPoint: id }),
  setError: (e) => set({ error: e }),
}));
