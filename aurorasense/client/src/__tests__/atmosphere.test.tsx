import { describe, expect, it } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import * as THREE from 'three';
import { ENV_COMPONENTS } from '../three/environments';
import type { SensoryPoint, SynestheticMapping } from '../types';

// Fog and background only take effect on the scene itself. An element with
// attach="fog" nested inside a <group> attaches to that group instead, where
// three.js ignores it. These tests render each environment and check the scene.

const point = (i: number): SensoryPoint => ({
  id: i,
  x: (i - 2) * 4,
  y: 2 + i,
  z: (2 - i) * 3,
  size: 1,
  hue: 0.1 * i,
  saturation: 0.6,
  lightness: 0.5,
  note: 'C4',
  velocity: 0.7,
  label: `Row ${i}`,
  value: i,
  category: null,
});

const mapping = (environment: SynestheticMapping['environment']): SynestheticMapping => ({
  environment,
  seed: 1,
  dimensions: { x: 'a', y: 'b', size: null, color: null, sound: null, label: null },
  palette: { baseHue: 0.5, hueSpan: 0.3, saturation: 0.6, lightnessRange: [0.4, 0.7] },
  motion: { speed: 1, particleDensity: 0.5, waveAmplitude: 1 },
  audio: { scale: ['C4', 'E4', 'G4'], tempoBpm: 90, reverb: 0.3, baseOctave: 4 },
  points: Array.from({ length: 6 }, (_, i) => point(i)),
  narrative: '',
  stats: { rowCount: 6, numericColumns: 2, categoricalColumns: 0 },
});

const EXPECTED: Record<keyof typeof ENV_COMPONENTS, { fog?: string; background?: string }> = {
  datascape: { fog: '#05070f' },
  neuralweb: { fog: '#05070f' },
  ocean: { fog: '#03182b', background: '#03182b' },
  cosmic: { background: '#020208' },
  geometric: { fog: '#05070f' },
};

describe('environment atmosphere', () => {
  for (const [id, want] of Object.entries(EXPECTED) as [keyof typeof ENV_COMPONENTS, (typeof EXPECTED)[keyof typeof ENV_COMPONENTS]][]) {
    it(`${id} puts its fog and background on the scene`, async () => {
      const Env = ENV_COMPONENTS[id];
      const r = await ReactThreeTestRenderer.create(<Env mapping={mapping(id)} />);
      // The renderer may load a different module copy of three, so check the
      // isFog and isColor flags rather than instanceof.
      const scene = r.scene.instance as THREE.Scene;
      if (want.fog) {
        const fog = scene.fog as THREE.Fog | null;
        expect(fog?.isFog).toBe(true);
        expect('#' + fog!.color.getHexString()).toBe(want.fog);
      }
      if (want.background) {
        const bg = scene.background as THREE.Color | null;
        expect(bg?.isColor).toBe(true);
        expect('#' + bg!.getHexString()).toBe(want.background);
      }
      await r.unmount();
    });
  }
});
