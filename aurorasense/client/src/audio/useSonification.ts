import { useCallback, useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import type { SensoryPoint, SynestheticMapping } from '../types';

/**
 * Sonification: the mapping's points become a sequenced melody.
 * - pitch = the point's note (data value on the user's preferred scale)
 * - velocity = the point's size dimension
 * - stereo position = the point's x (spatial audio)
 * - tempo + reverb come from the user's cognitive profile
 */
export function useSonification(mapping: SynestheticMapping | null) {
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const synthRef = useRef<Tone.PolySynth | null>(null);
  const pannerRef = useRef<Tone.Panner | null>(null);
  const seqRef = useRef<Tone.Sequence | null>(null);

  const teardown = useCallback(() => {
    seqRef.current?.stop();
    seqRef.current?.dispose();
    seqRef.current = null;
    Tone.getTransport().stop();
    Tone.getTransport().cancel();
    setPlaying(false);
    setCursor(null);
  }, []);

  useEffect(() => teardown, [mapping, teardown]);
  useEffect(() => {
    return () => {
      teardown();
      synthRef.current?.dispose();
      pannerRef.current?.dispose();
      synthRef.current = null;
      pannerRef.current = null;
    };
  }, [teardown]);

  const ensureAudio = useCallback(async (reverbWet: number) => {
    await Tone.start();
    if (!synthRef.current) {
      const panner = new Tone.Panner(0);
      const reverb = new Tone.Reverb({ decay: 3.2, wet: reverbWet });
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.02, decay: 0.25, sustain: 0.25, release: 0.9 },
      });
      synth.chain(panner, reverb, Tone.getDestination());
      synth.volume.value = -8;
      synthRef.current = synth;
      pannerRef.current = panner;
    }
  }, []);

  /** Play one point (used on 3D click). */
  const playPoint = useCallback(
    async (p: SensoryPoint) => {
      if (!mapping) return;
      await ensureAudio(mapping.audio.reverb);
      pannerRef.current!.pan.value = Math.max(-1, Math.min(1, p.x / 24));
      synthRef.current!.triggerAttackRelease(p.note, '8n', undefined, p.velocity);
    },
    [mapping, ensureAudio],
  );

  const toggle = useCallback(async () => {
    if (!mapping) return;
    if (playing) {
      teardown();
      return;
    }
    await ensureAudio(mapping.audio.reverb);
    const transport = Tone.getTransport();
    transport.bpm.value = mapping.audio.tempoBpm;

    const step = Math.max(1, Math.ceil(mapping.points.length / 96)); // cap sequence length
    const seqPoints = mapping.points.filter((_, i) => i % step === 0);

    const seq = new Tone.Sequence(
      (time, p: SensoryPoint) => {
        pannerRef.current!.pan.setValueAtTime(Math.max(-1, Math.min(1, p.x / 24)), time);
        synthRef.current!.triggerAttackRelease(p.note, '8n', time, p.velocity);
        Tone.getDraw().schedule(() => setCursor(p.id), time);
      },
      seqPoints,
      '8n',
    );
    seq.loop = true;
    seq.start(0);
    seqRef.current = seq;
    transport.start();
    setPlaying(true);
  }, [mapping, playing, ensureAudio, teardown]);

  return { playing, cursor, toggle, playPoint, stop: teardown };
}
