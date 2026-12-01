// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { SensoryPoint, SynestheticMapping } from '../types';

// Tone.js needs a real AudioContext, so the parts the hook uses are replaced
// with recorders. Nothing here makes sound or touches the network.
const h = vi.hoisted(() => {
  const transport = { bpm: { value: 0 }, start: vi.fn(), stop: vi.fn(), cancel: vi.fn() };
  const synths: { triggerAttackRelease: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] = [];
  const panners: { pan: { value: number; setValueAtTime: ReturnType<typeof vi.fn> }; dispose: ReturnType<typeof vi.fn> }[] = [];
  const sequences: {
    callback: (time: number, p: unknown) => void;
    events: unknown[];
    loop: boolean;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  }[] = [];
  return { transport, synths, panners, sequences, start: vi.fn(async () => {}) };
});

vi.mock('tone', () => {
  class Panner {
    pan = { value: 0, setValueAtTime: vi.fn() };
    dispose = vi.fn();
    constructor() {
      h.panners.push(this);
    }
  }
  class Reverb {}
  class Synth {}
  class PolySynth {
    volume = { value: 0 };
    chain = vi.fn();
    triggerAttackRelease = vi.fn();
    dispose = vi.fn();
    constructor() {
      h.synths.push(this);
    }
  }
  class Sequence {
    loop = false;
    start = vi.fn();
    stop = vi.fn();
    dispose = vi.fn();
    constructor(
      public callback: (time: number, p: unknown) => void,
      public events: unknown[],
    ) {
      h.sequences.push(this);
    }
  }
  return {
    start: h.start,
    Panner,
    Reverb,
    Synth,
    PolySynth,
    Sequence,
    getTransport: () => h.transport,
    getDestination: () => ({}),
    getDraw: () => ({ schedule: (fn: () => void) => fn() }),
  };
});

import { useSonification } from '../audio/useSonification';

function point(id: number, x = 0): SensoryPoint {
  return {
    id,
    x,
    y: 0,
    z: 0,
    size: 1,
    hue: 0,
    saturation: 50,
    lightness: 50,
    note: `C${(id % 3) + 3}`,
    velocity: 0.6,
    label: `p${id}`,
    value: id,
    category: null,
  };
}

function mapping(count: number, tempoBpm = 90): SynestheticMapping {
  return {
    environment: 'datascape',
    seed: 1,
    dimensions: { x: null, y: null, size: null, color: null, sound: null, label: null },
    palette: { baseHue: 0, hueSpan: 1, saturation: 50, lightnessRange: [30, 70] },
    motion: { speed: 1, particleDensity: 1, waveAmplitude: 1 },
    audio: { scale: ['C'], tempoBpm, reverb: 0.3, baseOctave: 3 },
    points: Array.from({ length: count }, (_, i) => point(i, i)),
    narrative: '',
    stats: { rowCount: count, numericColumns: 1, categoricalColumns: 0 },
  } as SynestheticMapping;
}

beforeEach(() => {
  h.synths.length = 0;
  h.panners.length = 0;
  h.sequences.length = 0;
  h.transport.bpm.value = 0;
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('useSonification', () => {
  it('does nothing without a mapping', async () => {
    const { result } = renderHook(() => useSonification(null));
    await act(() => result.current.toggle());
    await act(() => result.current.playPoint(point(1)));
    expect(h.start).not.toHaveBeenCalled();
    expect(result.current.playing).toBe(false);
  });

  it('plays a single point with its note, velocity and a clamped stereo position', async () => {
    const { result } = renderHook(({ m }) => useSonification(m), { initialProps: { m: mapping(3) } });
    await act(() => result.current.playPoint(point(2, 100)));
    expect(h.start).toHaveBeenCalledTimes(1);
    expect(h.panners[0].pan.value).toBe(1);
    expect(h.synths[0].triggerAttackRelease).toHaveBeenCalledWith('C5', '8n', undefined, 0.6);

    await act(() => result.current.playPoint(point(0, -12)));
    expect(h.panners[0].pan.value).toBe(-0.5);
    // The audio graph is built once and reused.
    expect(h.synths).toHaveLength(1);
  });

  it('starts a looping sequence at the mapping tempo and moves the cursor', async () => {
    const { result } = renderHook(({ m }) => useSonification(m), { initialProps: { m: mapping(5, 72) } });
    await act(() => result.current.toggle());
    expect(result.current.playing).toBe(true);
    expect(h.transport.bpm.value).toBe(72);
    expect(h.transport.start).toHaveBeenCalled();
    const seq = h.sequences[0];
    expect(seq.loop).toBe(true);
    expect(seq.start).toHaveBeenCalledWith(0);
    expect(seq.events).toHaveLength(5);

    act(() => seq.callback(1.5, point(3, 48)));
    expect(h.panners[0].pan.setValueAtTime).toHaveBeenCalledWith(1, 1.5);
    expect(h.synths[0].triggerAttackRelease).toHaveBeenCalledWith('C3', '8n', 1.5, 0.6);
    expect(result.current.cursor).toBe(3);
  });

  it('caps long datasets at 96 sequence steps', async () => {
    const { result } = renderHook(({ m }) => useSonification(m), { initialProps: { m: mapping(1000) } });
    await act(() => result.current.toggle());
    const events = h.sequences[0].events as SensoryPoint[];
    expect(events.length).toBeLessThanOrEqual(96);
    expect(events[0].id).toBe(0);
    expect(events[1].id).toBe(11);
  });

  it('stops on a second toggle and clears the cursor', async () => {
    const { result } = renderHook(({ m }) => useSonification(m), { initialProps: { m: mapping(4) } });
    await act(() => result.current.toggle());
    act(() => h.sequences[0].callback(0, point(2)));
    await act(() => result.current.toggle());
    expect(result.current.playing).toBe(false);
    expect(result.current.cursor).toBeNull();
    expect(h.sequences[0].stop).toHaveBeenCalled();
    expect(h.sequences[0].dispose).toHaveBeenCalled();
    expect(h.transport.stop).toHaveBeenCalled();
    expect(h.transport.cancel).toHaveBeenCalled();
  });

  it('stops playback when the mapping changes', async () => {
    const { result, rerender } = renderHook(({ m }) => useSonification(m), { initialProps: { m: mapping(4) } });
    await act(() => result.current.toggle());
    expect(result.current.playing).toBe(true);
    rerender({ m: mapping(6) });
    expect(result.current.playing).toBe(false);
    expect(h.sequences[0].dispose).toHaveBeenCalled();
  });

  it('releases the synth and panner on unmount', async () => {
    const { result, unmount } = renderHook(({ m }) => useSonification(m), { initialProps: { m: mapping(2) } });
    await act(() => result.current.playPoint(point(1)));
    unmount();
    expect(h.synths[0].dispose).toHaveBeenCalled();
    expect(h.panners[0].dispose).toHaveBeenCalled();
  });
});
