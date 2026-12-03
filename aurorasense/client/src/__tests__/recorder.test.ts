import { describe, expect, it } from 'vitest';
import { pickRecordingFormat } from '../lib/recorder';

const supports = (...types: string[]) => ({ isTypeSupported: (t: string) => types.includes(t) });

describe('pickRecordingFormat', () => {
  it('prefers WebM with VP9, then plain WebM, then MP4', () => {
    expect(pickRecordingFormat(supports('video/webm;codecs=vp9', 'video/mp4'))).toEqual({
      mimeType: 'video/webm;codecs=vp9',
      extension: 'webm',
    });
    expect(pickRecordingFormat(supports('video/webm'))?.mimeType).toBe('video/webm');
    expect(pickRecordingFormat(supports('video/mp4'))).toEqual({ mimeType: 'video/mp4', extension: 'mp4' });
  });

  it('returns null when the browser cannot record a canvas', () => {
    expect(pickRecordingFormat(undefined)).toBeNull();
    expect(pickRecordingFormat({})).toBeNull();
    expect(pickRecordingFormat(supports())).toBeNull();
    const noCapture = {} as HTMLCanvasElement;
    expect(pickRecordingFormat(supports('video/webm'), noCapture)).toBeNull();
  });
});
