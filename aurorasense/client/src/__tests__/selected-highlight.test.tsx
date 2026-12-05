import { describe, expect, it } from 'vitest';
import { act } from 'react';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import * as THREE from 'three';
import { ENV_COMPONENTS } from '../three/environments';
import { SELECTED_WHITEN, instanceColors, pointColor } from '../three/shared';
import { useStudio } from '../store';
import type { SensoryPoint, SynestheticMapping } from '../types';

// The selected point used to differ only by size, which the Ocean Depths glow
// could wash out. It is now also lifted toward white in every environment.

const point = (i: number): SensoryPoint => ({
  id: i,
  x: (i - 2) * 4,
  y: 2 + i,
  z: (2 - i) * 3,
  size: 1,
  hue: 40 * i,
  saturation: 0.8,
  lightness: 0.45,
  note: 'C4',
  velocity: 0.7,
  label: `Row ${i}`,
  value: i,
  category: null,
});

const points = Array.from({ length: 6 }, (_, i) => point(i));

const mapping = (environment: SynestheticMapping['environment']): SynestheticMapping => ({
  environment,
  seed: 1,
  dimensions: { x: 'a', y: 'b', size: null, color: null, sound: null, label: null },
  palette: { baseHue: 0.5, hueSpan: 0.3, saturation: 0.6, lightnessRange: [0.4, 0.7] },
  motion: { speed: 1, particleDensity: 0.5, waveAmplitude: 0 },
  audio: { scale: ['C4', 'E4', 'G4'], tempoBpm: 90, reverb: 0.3, baseOctave: 4 },
  points,
  narrative: '',
  stats: { rowCount: 6, numericColumns: 2, categoricalColumns: 0 },
});

const luminance = (arr: ArrayLike<number>, i: number) =>
  0.2126 * arr[i * 3] + 0.7152 * arr[i * 3 + 1] + 0.0722 * arr[i * 3 + 2];

describe('instanceColors', () => {
  it('uses each point color when nothing is selected', () => {
    const arr = instanceColors(points, null);
    points.forEach((p, i) => {
      const c = pointColor(p);
      expect(arr[i * 3]).toBeCloseTo(c.r, 6);
      expect(arr[i * 3 + 1]).toBeCloseTo(c.g, 6);
      expect(arr[i * 3 + 2]).toBeCloseTo(c.b, 6);
    });
  });

  it('lifts only the selected point toward white', () => {
    const plain = instanceColors(points, null);
    const arr = instanceColors(points, 3);
    const c = pointColor(points[3]);
    expect(arr[9]).toBeCloseTo(c.r + (1 - c.r) * SELECTED_WHITEN, 6);
    expect(luminance(arr, 3)).toBeGreaterThan(luminance(plain, 3) + 0.2);
    for (const i of [0, 1, 2, 4, 5]) expect(luminance(arr, i)).toBeCloseTo(luminance(plain, i), 6);
  });

  it('ignores a selected id that is not in the dataset', () => {
    expect(Array.from(instanceColors(points, 99))).toEqual(Array.from(instanceColors(points, null)));
  });
});

for (const id of ['ocean', 'datascape', 'neuralweb', 'cosmic', 'geometric'] as const) {
  it(`${id} brightens the selected point and restores it when cleared`, async () => {
    useStudio.setState({ selectedPoint: null });
    const Env = ENV_COMPONENTS[id];
    const r = await ReactThreeTestRenderer.create(<Env mapping={mapping(id)} />);
    const mesh = () => {
      const found: THREE.InstancedMesh[] = [];
      (r.scene.instance as THREE.Scene).traverse((o) => {
        const m = o as THREE.InstancedMesh;
        if (m.isInstancedMesh && m.instanceColor && m.count === 6) found.push(m);
      });
      return found[found.length - 1];
    };
    const before = luminance(mesh().instanceColor!.array, 2);
    await act(async () => useStudio.setState({ selectedPoint: 2 }));
    expect(luminance(mesh().instanceColor!.array, 2)).toBeCloseTo(before + (1 - before) * SELECTED_WHITEN, 5);
    expect(mesh().instanceColor!.version).toBeGreaterThan(0);
    await act(async () => useStudio.setState({ selectedPoint: null }));
    expect(luminance(mesh().instanceColor!.array, 2)).toBeCloseTo(before, 6);
    await r.unmount();
  });
}
