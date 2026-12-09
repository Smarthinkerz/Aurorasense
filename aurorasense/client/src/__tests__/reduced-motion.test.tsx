// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree, type RootState } from '@react-three/fiber';
import * as THREE from 'three';
import { ENV_COMPONENTS } from '../three/environments';
import { HeroAuroraScene } from '../three/SceneRoot';
import { REDUCED_MOTION_QUERY, ReducedMotionContext, sceneTime, useReducedMotion } from '../lib/motion';
import type { SensoryPoint, SynestheticMapping } from '../types';

// The 3D scenes used to keep drifting, pulsing and spinning for viewers whose system asks
// for reduced motion. That setting now freezes ambient motion in every environment.

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubMatchMedia(initial: boolean) {
  const listeners = new Set<() => void>();
  const mq = {
    matches: initial,
    media: REDUCED_MOTION_QUERY,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const matchMedia = vi.fn(() => mq);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    listeners,
    set(v: boolean) {
      mq.matches = v;
      listeners.forEach((fn) => fn());
    },
  };
}

describe('useReducedMotion', () => {
  it('reads the system setting and follows changes live', () => {
    const media = stubMatchMedia(true);
    const { result, unmount } = renderHook(() => useReducedMotion());
    expect(media.matchMedia).toHaveBeenCalledWith(REDUCED_MOTION_QUERY);
    expect(result.current).toBe(true);
    act(() => media.set(false));
    expect(result.current).toBe(false);
    act(() => media.set(true));
    expect(result.current).toBe(true);
    unmount();
    expect(media.listeners.size).toBe(0);
  });

  it('follows the setting on browsers with only the older addListener API', () => {
    let listener: (() => void) | null = null;
    const mq = {
      matches: false,
      media: REDUCED_MOTION_QUERY,
      addListener: (fn: () => void) => (listener = fn),
      removeListener: () => (listener = null),
    };
    vi.stubGlobal('matchMedia', () => mq);
    const { result, unmount } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    mq.matches = true;
    act(() => listener?.());
    expect(result.current).toBe(true);
    unmount();
    expect(listener).toBeNull();
  });

  it('assumes full motion when the browser cannot tell', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
  });
});

describe('sceneTime', () => {
  it('freezes at zero only when motion is reduced', () => {
    expect(sceneTime(12.5, false)).toBe(12.5);
    expect(sceneTime(12.5, true)).toBe(0);
  });
});

const point = (i: number): SensoryPoint => ({
  id: i,
  x: (i - 2) * 4,
  y: 2 + i,
  z: (2 - i) * 3,
  size: 1,
  hue: 40 * i,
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

/** Every instance matrix and group position in the scene, as one comparable list of numbers. */
function pose(scene: THREE.Scene): number[] {
  const out: number[] = [];
  scene.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (m.isInstancedMesh) out.push(...(m.instanceMatrix.array as Float32Array));
    else if ((o as THREE.Group).isGroup) out.push(o.position.x, o.position.y, o.position.z);
  });
  return out;
}

/** Shader speeds of drei Sparkles and the time uniform of drei Stars. */
function drift(scene: THREE.Scene): number[] {
  const out: number[] = [];
  scene.traverse((o) => {
    const p = o as THREE.Points;
    if (!p.isPoints) return;
    // Sparkles move by time times a per particle speed; Stars fold their speed into time.
    const speed = p.geometry.getAttribute('speed');
    const time = (p.material as THREE.ShaderMaterial).uniforms?.time;
    if (speed) out.push(...(speed.array as Float32Array));
    else if (time) out.push(time.value as number);
  });
  return out;
}

async function sceneAt(id: keyof typeof ENV_COMPONENTS, reduced: boolean) {
  const Env = ENV_COMPONENTS[id];
  let state: RootState | null = null;
  function Capture() {
    state = useThree();
    return null;
  }
  const r = await ReactThreeTestRenderer.create(
    <ReducedMotionContext.Provider value={reduced}>
      <Capture />
      <Env mapping={mapping(id)} />
    </ReducedMotionContext.Provider>,
  );
  const scene = r.scene.instance as THREE.Scene;
  const at = async (seconds: number) => {
    state!.clock.elapsedTime = seconds;
    await r.advanceFrames(1, 0.016);
    return { pose: pose(scene), drift: drift(scene) };
  };
  return { r, at };
}

const ENVIRONMENTS = Object.keys(ENV_COMPONENTS) as (keyof typeof ENV_COMPONENTS)[];

describe('3D environments with reduced motion', () => {
  it.each(ENVIRONMENTS)('%s holds still as time passes', async (id) => {
    const { r, at } = await sceneAt(id, true);
    const first = await at(0.5);
    const later = await at(9.25);
    expect(later.pose).toEqual(first.pose);
    expect(later.drift.every((v) => v === 0)).toBe(true);
    await r.unmount();
  });

  it.each(['datascape', 'ocean', 'cosmic'] as const)('%s still moves for everyone else', async (id) => {
    const { r, at } = await sceneAt(id, false);
    const first = await at(0.5);
    const later = await at(9.25);
    expect(later.pose).not.toEqual(first.pose);
    await r.unmount();
  });
});

describe('landing hero ribbon', () => {
  async function ribbonAt(still: boolean) {
    let state: RootState | null = null;
    function Capture() {
      state = useThree();
      return null;
    }
    const r = await ReactThreeTestRenderer.create(
      <>
        <Capture />
        <HeroAuroraScene still={still} />
      </>,
    );
    const scene = r.scene.instance as THREE.Scene;
    const at = async (seconds: number) => {
      state!.clock.elapsedTime = seconds;
      await r.advanceFrames(1, 0.016);
      let z: number[] = [];
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) z = Array.from(m.geometry.attributes.position.array as Float32Array);
      });
      return z;
    };
    return { r, at };
  }

  it('holds still when paused or when motion is reduced', async () => {
    const { r, at } = await ribbonAt(true);
    const first = await at(0.5);
    expect(first.length).toBeGreaterThan(0);
    expect(await at(9.25)).toEqual(first);
    await r.unmount();
  });

  it('waves for everyone else', async () => {
    const { r, at } = await ribbonAt(false);
    const first = await at(0.5);
    expect(await at(9.25)).not.toEqual(first);
    await r.unmount();
  });
});
