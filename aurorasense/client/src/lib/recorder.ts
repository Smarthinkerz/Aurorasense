/** A video container the browser can record a canvas into, with the file extension to save it under. */
export interface RecordingFormat {
  mimeType: string;
  extension: 'webm' | 'mp4';
}

// Ordered by preference. Chrome, Edge and Firefox record WebM; Safari records MP4.
const CANDIDATES: RecordingFormat[] = [
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
  { mimeType: 'video/mp4', extension: 'mp4' },
];

type RecorderSupport = { isTypeSupported?: (type: string) => boolean } | undefined;

/**
 * Picks the first format this browser can record, or null when canvas recording is not possible
 * (no MediaRecorder, no canvas capture, or no supported container).
 */
export function pickRecordingFormat(
  recorder: RecorderSupport = typeof MediaRecorder === 'undefined' ? undefined : MediaRecorder,
  canvas?: HTMLCanvasElement | null,
): RecordingFormat | null {
  if (!recorder || typeof recorder.isTypeSupported !== 'function') return null;
  if (canvas && typeof canvas.captureStream !== 'function') return null;
  return CANDIDATES.find((c) => recorder.isTypeSupported!(c.mimeType)) ?? null;
}

export const RECORDING_UNSUPPORTED =
  'This browser cannot record video. Try Chrome, Edge or Firefox, or use Export image.';
