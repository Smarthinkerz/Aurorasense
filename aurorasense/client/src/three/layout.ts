import type { SensoryPoint, SynestheticMapping } from '../types';

// Where each environment places its points. Shared by the environments (to
// draw them) and by the camera framing (to keep every point on screen).

export type Vec3 = [number, number, number];
export type PositionFn = (p: SensoryPoint, i: number) => Vec3;

/** Ocean Depths: depth follows data order, the layout is pulled in slightly. */
export function oceanPositions(count: number): PositionFn {
  return (p, i) => [p.x * 0.8, 6 - (i / Math.max(1, count - 1)) * 28, p.z * 0.8];
}

/** Abstract Geometric: a square grid of columns, height follows the value. */
export const GEO_GAP = 2.2;

/**
 * Ground position (x, z) of grid cell i out of count. The grid is centered on
 * the origin using the rows actually filled, so a short dataset is not pushed
 * toward one corner and the camera does not need to pull back for empty rows.
 */
export function geoCell(i: number, count: number): [number, number] {
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  const rows = Math.max(1, Math.ceil(count / cols));
  return [((i % cols) - (cols - 1) / 2) * GEO_GAP, (Math.floor(i / cols) - (rows - 1) / 2) * GEO_GAP];
}

export function geoPositions(count: number): PositionFn {
  return (p, i) => {
    const [x, z] = geoCell(i, count);
    return [x, p.y * 0.5 + 0.5, z];
  };
}

/** The position function an environment uses, or null for the raw x, y, z. */
export function positionsFor(mapping: SynestheticMapping): PositionFn | null {
  switch (mapping.environment) {
    case 'ocean':
      return oceanPositions(mapping.points.length);
    case 'geometric':
      return geoPositions(mapping.points.length);
    default:
      return null;
  }
}

/** Resting positions of every point in a mapping, as drawn. */
export function worldPositions(mapping: SynestheticMapping): Vec3[] {
  const fn = positionsFor(mapping);
  return mapping.points.map((p, i) => (fn ? fn(p, i) : [p.x, p.y, p.z]));
}

/** DataScape terrain: the side length it was designed at, in world units. */
export const TERRAIN_MIN_EXTENT = 46;
/** Ground left beyond the outermost point on each side, in world units. */
export const TERRAIN_MARGIN = 6;
/** Grid cells per side at the design extent, and the most ever used. */
export const TERRAIN_BASE_SEGMENTS = 64;
export const TERRAIN_MAX_SEGMENTS = 112;

/**
 * Side length and grid resolution of the DataScape terrain, so the ground
 * reaches past every point instead of ending under a spread out dataset.
 * Compact worlds keep the original 46 unit, 64 cell terrain.
 */
export function terrainSize(points: readonly Pick<SensoryPoint, 'x' | 'z'>[]): { extent: number; segments: number } {
  let reach = 0;
  for (const p of points) {
    const r = Math.max(Math.abs(p.x), Math.abs(p.z));
    if (Number.isFinite(r)) reach = Math.max(reach, r);
  }
  const extent = Math.max(TERRAIN_MIN_EXTENT, 2 * (reach + TERRAIN_MARGIN));
  // Keep roughly the same cell size as the design terrain, within a budget.
  const segments = Math.min(
    TERRAIN_MAX_SEGMENTS,
    Math.round((TERRAIN_BASE_SEGMENTS * extent) / TERRAIN_MIN_EXTENT),
  );
  return { extent, segments };
}
