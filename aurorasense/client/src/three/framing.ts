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
