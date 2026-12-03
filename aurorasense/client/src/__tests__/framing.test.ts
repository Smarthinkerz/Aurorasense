import { describe, expect, it } from 'vitest';
import { DESIGN_ASPECT, MAX_PULLBACK, framedPosition, pullbackForAspect } from '../three/framing';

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
