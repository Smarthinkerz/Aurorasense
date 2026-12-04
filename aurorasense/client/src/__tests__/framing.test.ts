import { describe, expect, it } from 'vitest';
import {
  DESIGN_ASPECT,
  FIT_MARGIN,
  MAX_FIT_PULLBACK,
  MAX_PULLBACK,
  STUDIO_FOV,
  framedPosition,
  pullbackForAspect,
  pullbackForPoints,
  shiftedFog,
  PORTRAIT_ELEVATION,
  STUDIO_CAMERA_BASE,
  studioCameraBase,
} from '../three/framing';
import { GEO_GAP, geoCell, geoPositions, oceanPositions, worldPositions } from '../three/layout';
import type { SensoryPoint, SynestheticMapping } from '../types';

describe('camera framing for screen shape', () => {
  it('leaves desktop and wide screens at the default distance', () => {
    expect(pullbackForAspect(DESIGN_ASPECT)).toBe(1);
    expect(pullbackForAspect(16 / 9)).toBe(1);
    // Continuous just below the design aspect, so resizing a window does not jump.
    expect(pullbackForAspect(DESIGN_ASPECT - 1e-6)).toBeCloseTo(1, 4);
    expect(framedPosition([0, 14, 30], 2)).toEqual([0, 14, 30]);
  });

  it('pulls back on a portrait phone so the visible width matches desktop', () => {
    const phone = 390 / 465;
    const k = pullbackForAspect(phone);
    // Visible width is proportional to distance * aspect; it should be at least the design width,
    // with only a modest margin on top.
    expect(k * phone).toBeGreaterThanOrEqual(DESIGN_ASPECT);
    expect(k * phone).toBeLessThan(DESIGN_ASPECT * 1.15);
    const [x, y, z] = framedPosition([0, 14, 30], phone);
    expect(x).toBe(0);
    expect(y / z).toBeCloseTo(14 / 30, 5);
    expect(z).toBeGreaterThan(30);
  });

  it('caps the pullback on very tall screens and ignores bad sizes', () => {
    expect(pullbackForAspect(0.2)).toBe(MAX_PULLBACK);
    expect(pullbackForAspect(0)).toBe(1);
    expect(pullbackForAspect(Number.NaN)).toBe(1);
    expect(pullbackForAspect(Infinity)).toBe(1);
  });

  it('stays inside the orbit controls maximum distance', () => {
    const dist = Math.hypot(...framedPosition([0, 14, 30], 0.1));
    expect(dist).toBeLessThanOrEqual(90);
  });
});

const BASE = [0, 14, 30] as const;

/** Projects a point for a camera at BASE * k looking at the origin; returns NDC x, y and depth. */
function project(
  p: readonly [number, number, number],
  k: number,
  aspect: number,
  base: readonly [number, number, number] = BASE,
) {
  const len = Math.hypot(...base);
  const f = [-base[0] / len, -base[1] / len, -base[2] / len];
  const r = [-f[2], 0, f[0]].map((v) => v / Math.hypot(f[2], f[0]));
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const v = [p[0] - base[0] * k, p[1] - base[1] * k, p[2] - base[2] * k];
  const d = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const depth = d(v, f);
  const t = Math.tan((STUDIO_FOV * Math.PI) / 360);
  return { x: d(v, r) / (depth * t * aspect), y: d(v, u) / (depth * t), depth };
}

describe('fitting the camera to the data', () => {
  // The server spreads points up to 44 units sideways and 35 deep for sparse profiles.
  const wide: [number, number, number][] = [
    [-44, 0.5, 35],
    [44, 12.5, 35],
    [-44, 12.5, -35],
    [44, 0.5, -35],
    [0, 6, 0],
  ];

  it('keeps every point of a widely spread world on screen, with a margin', () => {
    for (const aspect of [16 / 9, DESIGN_ASPECT, 1.18, 0.8]) {
      const k = pullbackForPoints(wide, BASE, aspect);
      expect(k).toBeGreaterThan(1);
      expect(k).toBeLessThan(MAX_FIT_PULLBACK);
      for (const p of wide) {
        const s = project(p, k, aspect);
        expect(s.depth).toBeGreaterThan(0);
        expect(Math.abs(s.x)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9);
        expect(Math.abs(s.y)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9);
      }
    }
  });

  it('keeps the widest world on screen in a tall tablet pane, even at the cap', () => {
    // 480 x 862: the Studio world pane on a 768 x 1024 tablet in portrait.
    const aspect = 480 / 862;
    const k = pullbackForPoints(wide, BASE, aspect);
    expect(k).toBe(MAX_FIT_PULLBACK);
    for (const p of wide) {
      const s = project(p, k, aspect);
      expect(Math.abs(s.x)).toBeLessThan(1);
      expect(Math.abs(s.y)).toBeLessThan(1);
    }
  });

  it('shows the point nearest the camera, which used to sit behind it', () => {
    // At the default distance this point is in front of the camera plane only barely, and far off to the side.
    expect(Math.abs(project([44, 0.5, 35], 1, 16 / 9).x)).toBeGreaterThan(1);
    const k = pullbackForPoints(wide, BASE, 16 / 9);
    expect(Math.abs(project([44, 0.5, 35], k, 16 / 9).x)).toBeLessThan(1);
  });

  it('leaves compact worlds at the default distance on wide screens', () => {
    const compact: [number, number, number][] = [
      [-10, 1, 8],
      [10, 12, -8],
    ];
    expect(pullbackForPoints(compact, BASE, 16 / 9)).toBe(1);
    expect(pullbackForPoints(compact, BASE, DESIGN_ASPECT)).toBe(1);
  });

  it('frames compact data closer on a portrait tablet, with every point still on screen', () => {
    const compact: [number, number, number][] = [
      [-10, 1, 8],
      [10, 12, -8],
      [-10, 12, -8],
      [10, 1, 8],
    ];
    for (const aspect of [768 / 1024, 0.8, 0.6]) {
      const k = pullbackForPoints(compact, BASE, aspect);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThan(pullbackForAspect(aspect));
      for (const p of compact) {
        const s = project(p, k, aspect);
        expect(s.depth).toBeGreaterThan(0);
        expect(Math.abs(s.x)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9);
        expect(Math.abs(s.y)).toBeLessThanOrEqual(1 - FIT_MARGIN + 1e-9);
      }
    }
  });

  it('never moves closer than the default distance on portrait screens', () => {
    expect(pullbackForPoints([[0, 0, 0]], BASE, 0.5)).toBe(1);
  });

  it('falls back to the screen shape rule for empty or bad input', () => {
    expect(pullbackForPoints([], BASE, 0.8)).toBe(pullbackForAspect(0.8));
    expect(pullbackForPoints(wide, BASE, 0)).toBe(1);
    expect(pullbackForPoints(wide, BASE, Number.NaN)).toBe(1);
    expect(pullbackForPoints(wide, [0, 0, 0], 1.5)).toBe(1);
  });

  it('caps the pullback for absurd coordinates', () => {
    expect(pullbackForPoints([[5000, 0, 0]], BASE, 1.5)).toBe(MAX_FIT_PULLBACK);
    expect(MAX_FIT_PULLBACK).toBeGreaterThanOrEqual(MAX_PULLBACK);
  });

  it('moves fog back by the extra camera distance only', () => {
    expect(shiftedFog(30, 90, BASE, 1)).toEqual([30, 90]);
    const extra = Math.hypot(...BASE);
    const [n, f] = shiftedFog(30, 90, BASE, 2);
    expect(n).toBeCloseTo(30 + extra, 6);
    expect(f).toBeCloseTo(90 + extra, 6);
    expect(shiftedFog(30, 90, BASE, 0.5)).toEqual([30, 90]);
  });
});

describe('world layout used for framing', () => {
  const pt = (x: number, y: number, z: number) => ({ x, y, z }) as SensoryPoint;
  const mapping = (environment: SynestheticMapping['environment'], points: SensoryPoint[]) =>
    ({ environment, points }) as SynestheticMapping;

  it('uses raw coordinates for terrain, web and cosmic worlds', () => {
    const pts = [pt(1, 2, 3), pt(-4, 5, -6)];
    for (const env of ['datascape', 'neuralweb', 'cosmic'] as const) {
      expect(worldPositions(mapping(env, pts))).toEqual([
        [1, 2, 3],
        [-4, 5, -6],
      ]);
    }
  });

  it('matches the ocean descent and the geometric grid', () => {
    const pts = [pt(10, 4, -10), pt(0, 8, 0), pt(-10, 2, 10)];
    expect(worldPositions(mapping('ocean', pts))).toEqual(pts.map((p, i) => oceanPositions(3)(p, i)));
    expect(worldPositions(mapping('ocean', pts))[2][1]).toBe(-22);
    expect(worldPositions(mapping('geometric', pts))).toEqual(pts.map((p, i) => geoPositions(3)(p, i)));
    // 3 points: 2 columns, 2 rows, centered on the origin.
    expect(worldPositions(mapping('geometric', pts))[0]).toEqual([-1.1, 2.5, -1.1]);
  });

  it('centers the geometric grid on the origin for any count', () => {
    expect(geoCell(0, 1)).toEqual([0, 0]);
    for (let n = 1; n <= 80; n++) {
      const cells = Array.from({ length: n }, (_, i) => geoCell(i, n));
      const xs = cells.map((c) => c[0]);
      const zs = cells.map((c) => c[1]);
      expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 9);
      expect(Math.min(...zs) + Math.max(...zs)).toBeCloseTo(0, 9);
      // Neighbors stay one gap apart and no two cells overlap.
      expect(new Set(cells.map((c) => c.join(','))).size).toBe(n);
    }
    // 5 points fill 2 of 3 rows; the empty third row no longer shifts the grid.
    expect(geoCell(0, 5)).toEqual([-GEO_GAP, -GEO_GAP / 2]);
    expect(geoCell(4, 5)).toEqual([0, GEO_GAP / 2]);
  });

  it('frames a centered geometric grid no further back than the old corner offset one', () => {
    const n = 12;
    const pts = Array.from({ length: n }, () => pt(0, 4, 0));
    const centered = worldPositions(mapping('geometric', pts));
    const cols = Math.ceil(Math.sqrt(n));
    const old = centered.map((p, i) => [((i % cols) - cols / 2) * GEO_GAP, p[1], (Math.floor(i / cols) - cols / 2) * GEO_GAP] as const);
    const base = studioCameraBase(0.5);
    expect(pullbackForPoints(centered, base, 0.5)).toBeLessThanOrEqual(pullbackForPoints(old, base, 0.5));
  });
});

describe('camera angle for portrait screens', () => {
  const elevation = (b: readonly number[]) => (Math.atan2(b[1], Math.hypot(b[0], b[2])) * 180) / Math.PI;

  it('keeps the default camera on landscape and square screens, and for bad input', () => {
    for (const a of [1, 1.4, 16 / 9, 3, 0, -1, Number.NaN, Infinity]) {
      expect(studioCameraBase(a)).toEqual([...STUDIO_CAMERA_BASE]);
    }
    expect(STUDIO_CAMERA_BASE).toEqual(BASE);
  });

  it('tilts up smoothly as the screen narrows, at the same distance', () => {
    const len = Math.hypot(...STUDIO_CAMERA_BASE);
    let last = elevation(STUDIO_CAMERA_BASE);
    expect(elevation(studioCameraBase(1 - 1e-6))).toBeCloseTo(last, 3);
    for (const a of [0.9, 0.75, 0.6, 0.5]) {
      const b = studioCameraBase(a);
      expect(Math.hypot(...b)).toBeCloseTo(len, 9);
      expect(elevation(b)).toBeGreaterThan(last);
      last = elevation(b);
    }
    expect(elevation(studioCameraBase(0.5))).toBeCloseTo(PORTRAIT_ELEVATION, 9);
    expect(elevation(studioCameraBase(0.3))).toBeCloseTo(PORTRAIT_ELEVATION, 9);
  });

  it('keeps every point on screen from the tilted camera', () => {
    const spread: [number, number, number][] = [
      [-44, 0.5, 35],
      [44, 12.5, 35],
      [-44, 12.5, -35],
      [44, 0.5, -35],
      [-18, 1, 14],
      [18, 12, -14],
    ];
    for (const aspect of [768 / 1024, 480 / 860, 390 / 590]) {
      const base = studioCameraBase(aspect);
      const k = pullbackForPoints(spread, base, aspect);
      for (const p of spread) {
        const s = project(p, k, aspect, base);
        expect(s.depth).toBeGreaterThan(0);
        expect(Math.abs(s.x)).toBeLessThan(1);
        expect(Math.abs(s.y)).toBeLessThan(1);
      }
    }
  });
});
