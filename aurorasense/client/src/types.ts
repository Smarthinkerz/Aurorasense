export type EnvironmentId = 'datascape' | 'neuralweb' | 'ocean' | 'cosmic' | 'geometric';

export interface User {
  id: string;
  email: string;
  name: string;
  tier: 'free' | 'pro' | 'enterprise';
}

export interface ColumnStats {
  name: string;
  kind: 'numeric' | 'categorical' | 'datetime' | 'text';
  min?: number;
  max?: number;
  mean?: number;
  stddev?: number;
  distinct?: number;
  categories?: string[];
  nullCount: number;
}

export interface DatasetSummary {
  id: string;
  name: string;
  sourceType: string;
  live: boolean;
  rowCount: number;
  columns: ColumnStats[];
  createdAt: string;
}

export interface SensoryPoint {
  id: number;
  x: number;
  y: number;
  z: number;
  size: number;
  hue: number;
  saturation: number;
  lightness: number;
  note: string;
  velocity: number;
  label: string;
  value: number | null;
  category: string | null;
}

export interface SynestheticMapping {
  environment: EnvironmentId;
  seed: number;
  dimensions: {
    x: string | null;
    y: string | null;
    size: string | null;
    color: string | null;
    sound: string | null;
    label: string | null;
  };
  palette: { baseHue: number; hueSpan: number; saturation: number; lightnessRange: [number, number] };
  motion: { speed: number; particleDensity: number; waveAmplitude: number };
  audio: { scale: string[]; tempoBpm: number; reverb: number; baseOctave: number };
  points: SensoryPoint[];
  narrative: string;
  stats: { rowCount: number; numericColumns: number; categoricalColumns: number };
}

export interface EnvironmentInfo {
  id: EnvironmentId;
  label: string;
  description: string;
  available: boolean;
}

export interface TierSpec {
  name: 'free' | 'pro' | 'enterprise';
  label: string;
  monthlyPriceUsd: number;
  uploadsPerMonth: number | null;
  environments: string[] | 'all';
  realtime: boolean;
  export4k: boolean;
  collaboration: boolean;
  apiAccess: boolean;
}
