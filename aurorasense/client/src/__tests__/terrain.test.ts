import { describe, expect, it } from 'vitest';
import {
  TERRAIN_BASE_SEGMENTS,
  TERRAIN_MARGIN,
  TERRAIN_MAX_SEGMENTS,
  TERRAIN_MIN_EXTENT,
  terrainSize,
} from '../three/layout';

describe('DataScape terrain size', () => {
  it('keeps the original terrain for compact worlds and empty datasets', () => {
    expect(terrainSize([])).toEqual({ extent: TERRAIN_MIN_EXTENT, segments: TERRAIN_BASE_SEGMENTS });
    expect(terrainSize([{ x: -15, z: 12 }, { x: 10, z: -16 }])).toEqual({
      extent: TERRAIN_MIN_EXTENT,
      segments: TERRAIN_BASE_SEGMENTS,
    });
  });

  it('reaches past the outermost point of a spread out world', () => {
    // A sparse profile can place points 44 units sideways and 35 deep.
    const pts = [{ x: -44, z: 3 }, { x: 20, z: 35 }, { x: 0, z: 0 }];
    const { extent } = terrainSize(pts);
    for (const p of pts) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(extent / 2 - TERRAIN_MARGIN);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(extent / 2 - TERRAIN_MARGIN);
    }
    expect(extent).toBe(2 * (44 + TERRAIN_MARGIN));
  });

  it('keeps cell size close to the design terrain without exceeding the grid budget', () => {
    const mid = terrainSize([{ x: 30, z: 0 }]);
    expect(mid.segments).toBeGreaterThan(TERRAIN_BASE_SEGMENTS);
    expect(mid.extent / mid.segments).toBeCloseTo(TERRAIN_MIN_EXTENT / TERRAIN_BASE_SEGMENTS, 1);
    expect(terrainSize([{ x: 500, z: -500 }]).segments).toBe(TERRAIN_MAX_SEGMENTS);
  });

  it('ignores non finite coordinates', () => {
    expect(terrainSize([{ x: Number.NaN, z: Infinity }, { x: 5, z: 5 }]).extent).toBe(TERRAIN_MIN_EXTENT);
  });
});
