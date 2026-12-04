// The worlds are laid out wide. Three.js keeps the vertical field of view
// fixed, so on a portrait screen the left and right of the world fall outside
// the frame. These helpers pull the camera back on narrow screens so the
// horizontal view stays roughly what it is on a desktop screen.

/** Width over height that the default camera distance was tuned for. */
export const DESIGN_ASPECT = 1.4;
/** Never pull back more than this, so a very tall screen still shows detail. */
export const MAX_PULLBACK = 2.6;
/** Extra room at the sides on the narrowest screens (0.15 means 15 percent). */
export const EDGE_MARGIN = 0.15;

/** Factor to multiply the default camera distance by for a given aspect. */
export function pullbackForAspect(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= DESIGN_ASPECT) return 1;
  // Horizontal half angle: tan(h/2) = aspect * tan(v/2). Holding the visible
  // width constant means distance scales with DESIGN_ASPECT / aspect. A small
  // margin that grows as the screen narrows keeps edge points off the border.
  const margin = 1 + EDGE_MARGIN * (1 - aspect / DESIGN_ASPECT);
  return Math.min((DESIGN_ASPECT / aspect) * margin, MAX_PULLBACK);
}

/** Camera position for an aspect, keeping the direction of the base position. */
export function framedPosition(base: readonly [number, number, number], aspect: number): [number, number, number] {
  const k = pullbackForAspect(aspect);
  return [base[0] * k, base[1] * k, base[2] * k];
}

/** Default studio camera position, tuned for desktop screens. */
export const STUDIO_CAMERA_BASE: readonly [number, number, number] = [0, 14, 30];
/** Camera elevation, in degrees, on the narrowest portrait screens. */
export const PORTRAIT_ELEVATION = 48;
/** Aspect at or below which the full portrait elevation applies. */
const PORTRAIT_FULL_ASPECT = 0.5;

/**
 * Studio camera position for a screen shape. The worlds are flat and wide, so
 * on a portrait screen a low camera leaves them as a thin band with empty
 * space above and below. Tilting the camera up shows more of the ground's
 * depth instead. Landscape screens keep the default; between square and the
 * narrowest portrait the angle changes smoothly, so resizing does not jump.
 * The distance from the origin stays the same.
 */
export function studioCameraBase(aspect: number): [number, number, number] {
  const [bx, by, bz] = STUDIO_CAMERA_BASE;
  if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= 1) return [bx, by, bz];
  const len = Math.hypot(bx, by, bz);
  const base = Math.atan2(by, Math.hypot(bx, bz));
  const t = Math.min(1, (1 - aspect) / (1 - PORTRAIT_FULL_ASPECT));
  const elev = base + t * ((PORTRAIT_ELEVATION * Math.PI) / 180 - base);
  return [0, len * Math.sin(elev), len * Math.cos(elev)];
}

/** Vertical field of view of the studio camera, in degrees. */
export const STUDIO_FOV = 55;
/** Never pull back further than this factor, however spread out the data is. */
export const MAX_FIT_PULLBACK = 6;
/** Fraction of the half screen kept free around the outermost points. */
export const FIT_MARGIN = 0.12;
/** Extra room for a point's own radius, in world units. */
const POINT_PAD = 1;

type V3 = readonly [number, number, number];

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): [number, number, number] => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * Smallest factor to multiply the base camera position by (camera looking at
 * the origin) so that every point is on screen with a margin. Never closer
 * than the default distance, so compact worlds on wide screens look exactly
 * as before. On portrait screens the points decide: a compact dataset is
 * framed closer instead of shrinking into a band sized for the whole world.
 * Without points, the screen shape rule applies.
 */
export function pullbackForPoints(
  points: readonly V3[],
  base: V3,
  aspect: number,
  fovDeg = STUDIO_FOV,
): number {
  const shapeOnly = pullbackForAspect(aspect);
  if (!points.length || !Number.isFinite(aspect) || aspect <= 0) return shapeOnly;
  const floor = 1;
  const baseLen = Math.hypot(base[0], base[1], base[2]);
  if (!baseLen) return shapeOnly;
  // Camera basis. Moving the camera along the base direction changes only the
  // depth of each point, so the needed distance has a closed form.
  const forward = norm([-base[0], -base[1], -base[2]]);
  const right = norm(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const tanV = Math.tan(((fovDeg * Math.PI) / 180) / 2) * (1 - FIT_MARGIN);
  const tanH = tanV * aspect;
  let needed = 0;
  for (const p of points) {
    const sx = Math.abs(dot(p, right)) + POINT_PAD;
    const sy = Math.abs(dot(p, up)) + POINT_PAD;
    // depth = dot(p, forward) + distance; it must cover the screen half widths.
    const depth = Math.max(sx / tanH, sy / tanV, 2);
    needed = Math.max(needed, depth - dot(p, forward));
  }
  const k = needed / baseLen;
  return Math.min(Math.max(floor, k), MAX_FIT_PULLBACK);
}

/**
 * Fog ranges are tuned for the default camera distance. When the camera pulls
 * back, shift them by the same amount so the far side of the world stays clear.
 */
export function shiftedFog(near: number, far: number, base: V3, factor: number): [number, number] {
  const extra = Math.max(0, (factor - 1) * Math.hypot(base[0], base[1], base[2]));
  return [near + extra, far + extra];
}
