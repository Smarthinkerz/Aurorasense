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
export function geoPositions(count: number): PositionFn {
  const cols = Math.ceil(Math.sqrt(count));
  return (p, i) => {
    const cx = (i % cols) - cols / 2;
    const cz = Math.floor(i / cols) - cols / 2;
    return [cx * GEO_GAP, p.y * 0.5 + 0.5, cz * GEO_GAP];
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
