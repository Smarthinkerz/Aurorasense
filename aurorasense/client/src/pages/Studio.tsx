import { ChangeEvent, DragEvent, FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router';
import { io, type Socket } from 'socket.io-client';
import { api, tokenStore, ApiError } from '../lib/api';
import { useAuth, useStudio } from '../store';
import { SceneRoot } from '../three/SceneRoot';
import { CALM_SCENE_KEY, readMotionChoice, useReducedMotion, writeMotionChoice } from '../lib/motion';
import { useSonification } from '../audio/useSonification';
import { detectFormat, type PasteFormat } from '../lib/detectFormat';
import { columnLabel, describePoint, nextResetLabel, readableNumber, rowLabel } from '../lib/format';
import { pickRecordingFormat, RECORDING_UNSUPPORTED } from '../lib/recorder';
import type { DatasetSummary, EnvironmentId } from '../types';

const FORMAT_LABEL: Record<PasteFormat, string> = { csv: 'CSV', json: 'JSON', text: 'plain text' };


/** Workbooks: only the first sheet is read, so say which one and how to use another. */
function otherSheetsNote(sheetName: string, count: number): string {
  const others = count - 1;
  const skipped = others === 1 ? 'The other sheet was not read.' : `The other ${others} sheets were not read.`;
  return `Only the first sheet, "${sheetName}", was read. ${skipped} To use another sheet, move it to the first position in Excel or export it as CSV.`;
}

export default function Studio() {
  const { user, hasProfile, logout } = useAuth();
  const studio = useStudio();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [uploading, setUploading] = useState(false);
  // Each message gets a sequence number so the same message twice in a row (pressing a Pro
  // only control again, say) is inserted afresh and announced again instead of ignored.
  const [noticeState, setNotice] = useReducer(
    (s: { text: string | null; seq: number }, text: string | null) => ({ text, seq: s.seq + 1 }),
    { text: null, seq: 0 },
  );
  const notice = noticeState.text;
  const fileInput = useRef<HTMLInputElement>(null);
  const { playing, cursor, toggle, playPoint } = useSonification(studio.mapping);
  const nowPlayingLabel =
    playing && cursor !== null && studio.mapping
      ? (studio.mapping.points.find((p) => p.id === cursor)?.label ?? '')
      : null;
  // Free plans have a monthly cap. Say so before a file is picked instead of after it is sent.
  const atUploadLimit = studio.uploadsRemaining !== null && studio.uploadsRemaining <= 0;
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const datasetListRef = useRef<HTMLUListElement>(null);
  /**
   * Where keyboard focus should go once an upload or paste settles. The target button is disabled
   * while parsing (which drops focus), so focusing it in a timer can race the re-render and land on
   * the page body. An effect after every render waits until it is enabled again. When the last free
   * upload was just used the button stays disabled, so focus goes to the dataset that was just added.
   */
  const pendingFocus = useRef<'upload' | 'paste' | null>(null);

  useEffect(() => {
    void studio.loadDatasets();
    void studio.loadEnvironments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------ Upload ------------------------------ */
  const announceParsed = useCallback(
    async (res: { dataset: DatasetSummary; truncated?: boolean; sheets?: { read: string; count: number }; words?: { kept: number; found: number } }) => {
      await studio.loadDatasets();
      studio.selectDataset(res.dataset.id);
      const parsed = res.truncated
        ? `"${res.dataset.name}" parsed: the first ${rowLabel(res.dataset.rowCount)} were kept. Larger files are trimmed to this limit.`
        : res.words && res.words.found > res.words.kept
          ? `"${res.dataset.name}" parsed: the ${readableNumber(res.words.kept)} most used words were kept out of ${readableNumber(res.words.found)} different words.`
          : `"${res.dataset.name}" parsed: ${rowLabel(res.dataset.rowCount)}.`;
      setNotice(res.sheets && res.sheets.count > 1 ? `${parsed} ${otherSheetsNote(res.sheets.read, res.sheets.count)}` : parsed);
    },
    [studio],
  );

  const uploadFile = useCallback(
    async (file: File) => {
      setUploading(true);
      setNotice(null);
      try {
        const form = new FormData();
        form.append('file', file);
        await announceParsed(await api.upload('/datasets', form));
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Upload failed.');
      } finally {
        setUploading(false);
      }
    },
    [announceParsed],
  );

  const onFile = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      // The upload button is disabled while parsing, which drops focus. Return it afterwards so
      // keyboard users can hear the result and pick another file.
      pendingFocus.current = 'upload';
      await uploadFile(file);
    },
    [uploadFile],
  );

  /* ---------------------------- Drag and drop ---------------------------- */
  const [dragActive, setDragActive] = useState(false);
  const dragDepth = useRef(0);
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const onDragEnter = useCallback((e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragActive(true);
  }, []);

  const onDragOver = useCallback(
    (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = uploading || atUploadLimit ? 'none' : 'copy';
    },
    [atUploadLimit, uploading],
  );

  const onDragLeave = useCallback((e: DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragActive(false);
  }, []);

  const onDrop = useCallback(
    (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragActive(false);
      if (uploading) return;
      if (atUploadLimit) {
        setNotice(`You have used all your uploads this month. The count starts over on ${nextResetLabel()}.`);
        return;
      }
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      if (files.length > 1) {
        setNotice('Drop one file at a time.');
        return;
      }
      // A dropped folder arrives as a File with no contents; say so instead of uploading it.
      const entry = e.dataTransfer?.items?.[0]?.webkitGetAsEntry?.();
      if (entry?.isDirectory) {
        setNotice('Folders cannot be uploaded. Drop a single file from inside the folder.');
        return;
      }
      if (files[0].size === 0) {
        setNotice(`"${files[0].name}" is empty. Choose a file that has data in it.`);
        return;
      }
      void uploadFile(files[0]);
    },
    [atUploadLimit, uploadFile, uploading],
  );

  /* ------------------------------ Paste ------------------------------- */
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteName, setPasteName] = useState('');
  const [pasteFormat, setPasteFormat] = useState<'auto' | PasteFormat>('auto');
  const [pasteError, setPasteError] = useState<string | null>(null);
  const pasteToggleRef = useRef<HTMLButtonElement>(null);
  const pasteTextRef = useRef<HTMLTextAreaElement>(null);
  const detectedFormat = detectFormat(pasteText);

  const closePaste = useCallback(() => {
    pendingFocus.current = 'paste';
    setPasteOpen(false);
    setPasteError(null);
  }, []);

  useEffect(() => {
    const want = pendingFocus.current;
    if (!want || uploading) return;
    pendingFocus.current = null;
    const target = want === 'upload' ? uploadButtonRef.current : pasteToggleRef.current;
    if (target && !target.disabled) target.focus();
    else datasetListRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
  });

  const onPasteSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      // Errors stay inside the panel, next to the field they are about, so they are
      // read once and tied to the data box instead of the status line far below.
      if (!pasteText.trim()) {
        setPasteError('Paste some data first.');
        pasteTextRef.current?.focus();
        return;
      }
      setUploading(true);
      setNotice(null);
      setPasteError(null);
      try {
        const res = await api.post('/datasets', {
          content: pasteText,
          sourceType: pasteFormat === 'auto' ? detectedFormat : pasteFormat,
          ...(pasteName.trim() ? { name: pasteName.trim() } : {}),
        });
        await announceParsed(res);
        setPasteText('');
        setPasteName('');
        setPasteFormat('auto');
        closePaste();
      } catch (err) {
        setPasteError(err instanceof Error ? err.message : 'Upload failed.');
        requestAnimationFrame(() => pasteTextRef.current?.focus());
      } finally {
        setUploading(false);
      }
    },
    [announceParsed, closePaste, detectedFormat, pasteFormat, pasteName, pasteText],
  );

  /* ------------------------------ Delete ------------------------------- */
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>());

  // Start on Cancel so a stray Enter never deletes data.
  useEffect(() => {
    if (confirmingId) cancelRef.current?.focus();
  }, [confirmingId]);

  const cancelDelete = useCallback(() => {
    const id = confirmingId;
    setConfirmingId(null);
    if (id) requestAnimationFrame(() => deleteButtons.current.get(id)?.focus());
  }, [confirmingId]);

  const confirmDelete = useCallback(
    async (id: string, name: string) => {
      setDeleting(true);
      try {
        await studio.removeDataset(id);
        setNotice(`"${name}" deleted.`);
        setConfirmingId(null);
        // The row is gone, so keep keyboard focus inside the datasets panel.
        uploadButtonRef.current?.focus();
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'The dataset could not be deleted.');
      } finally {
        setDeleting(false);
      }
    },
    [studio],
  );

  /* ------------------------- Live data (socket) ------------------------ */
  const activeDataset = studio.datasets.find((d) => d.id === studio.activeDatasetId);
  const [liveOn, setLiveOn] = useState(false);
  const isFree = user?.tier === 'free';
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    setLiveOn(false);
  }, [studio.activeDatasetId]);

  useEffect(() => {
    if (!liveOn || !studio.activeDatasetId) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }
    const datasetId = studio.activeDatasetId;
    const socket = io({ auth: { token: tokenStore.get() } });
    let wasConnected = false;
    // Join on every connect so the stream resumes after socket.io reconnects.
    socket.on('connect', () => {
      socket.emit('stream:join', datasetId);
      setNotice(wasConnected ? 'Live data reconnected.' : 'Live data on.');
      wasConnected = true;
    });
    socket.on('connect_error', () => {
      if (!socket.active) {
        // The server refused the connection, so retrying will not help.
        setNotice('Your session has ended. Sign in again to use live data.');
        setLiveOn(false);
      } else if (!wasConnected) {
        setNotice('Live data could not connect. Check your connection and try again.');
        setLiveOn(false);
      }
    });
    socket.on('disconnect', (reason: string) => {
      if (reason === 'io client disconnect') return;
      if (reason === 'io server disconnect') {
        setNotice('Live data stopped. Press Go live to start it again.');
        setLiveOn(false);
        return;
      }
      setNotice('Live data lost its connection. It will resume when the connection returns.');
    });
    socket.on('stream:tick', (tick) => studio.setLiveTick(tick));
    socket.on('stream:error', (e: { error: string }) => {
      setNotice(e.error);
      setLiveOn(false);
    });
    socketRef.current = socket;
    return () => {
      socket.emit('stream:leave', datasetId);
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveOn, studio.activeDatasetId]);

  /* ------------------------------ Export ------------------------------ */
  // Calm scene: a still world without changing the system setting. Hidden when the system
  // already asks for reduced motion, since the world is then still anyway.
  const systemReducedMotion = useReducedMotion();
  const [calm, setCalm] = useState(() => readMotionChoice(CALM_SCENE_KEY));
  const toggleCalm = () => {
    setCalm((c) => {
      writeMotionChoice(CALM_SCENE_KEY, !c);
      return !c;
    });
  };
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.download = `aurorasense-${studio.activeEnvironment}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    setNotice('Image exported.');
    void api.post('/analytics/events', { type: 'export_png' });
  }, [studio.activeEnvironment]);

  const toggleRecord = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (user?.tier === 'free') {
      setNotice('Video capture is a Pro feature. Image export is free.');
      return;
    }
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    const format = pickRecordingFormat(undefined, canvas);
    if (!format) {
      setNotice(RECORDING_UNSUPPORTED);
      return;
    }
    let stream: MediaStream;
    let rec: MediaRecorder;
    try {
      stream = canvas.captureStream(30);
      rec = new MediaRecorder(stream, { mimeType: format.mimeType });
    } catch {
      setNotice(RECORDING_UNSUPPORTED);
      return;
    }
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      recorderRef.current = null;
      setRecording(false);
      if (!chunks.length) {
        setNotice('Nothing was recorded. Try recording for a little longer.');
        return;
      }
      const url = URL.createObjectURL(new Blob(chunks, { type: format.mimeType.split(';')[0] }));
      const a = document.createElement('a');
      a.download = `aurorasense-${studio.activeEnvironment}.${format.extension}`;
      a.href = url;
      a.click();
      // Revoking right away can cancel the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNotice('Video saved.');
      void api.post('/analytics/events', { type: 'export_video' });
    };
    try {
      rec.start();
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setNotice(RECORDING_UNSUPPORTED);
      return;
    }
    recorderRef.current = rec;
    setRecording(true);
    setNotice('Recording. Press Stop recording to save the video.');
  }, [recording, user, studio.activeEnvironment]);

  // Stop a recording that is still running when the Studio closes.
  useEffect(
    () => () => {
      const rec = recorderRef.current;
      if (rec) {
        rec.onstop = null;
        if (rec.state !== 'inactive') rec.stop();
        rec.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );

  /* ------------------------------ Upgrade ------------------------------ */
  const upgrade = useCallback(async (tier: 'pro' | 'enterprise') => {
    try {
      const res = await api.post('/billing/checkout', { tier });
      window.location.href = res.url;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PAYMENTS_DISABLED') {
        setNotice('Checkout is not configured on this deployment yet — add Stripe keys to enable it.');
      } else {
        setNotice(err instanceof Error ? err.message : 'Checkout failed.');
      }
    }
  }, []);

  /** Keyboard and button access to the points: select, play and announce the next one. */
  const stepPoint = useCallback(
    (dir: 1 | -1) => {
      const pts = studio.mapping?.points;
      if (!pts?.length) return;
      const idx = pts.findIndex((p) => p.id === studio.selectedPoint);
      const next = idx === -1 ? (dir === 1 ? 0 : pts.length - 1) : (idx + dir + pts.length) % pts.length;
      const p = pts[next];
      studio.setSelectedPoint(p.id);
      setNotice(`Point ${next + 1} of ${pts.length}: ${describePoint(p, studio.mapping?.dimensions?.y)}`);
      void playPoint(p);
    },
    [studio, playPoint],
  );

  const onSceneKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      stepPoint(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      stepPoint(-1);
    }
  };

  const selected = useMemo(
    () => studio.mapping?.points.find((p) => p.id === studio.selectedPoint) ?? null,
    [studio.mapping, studio.selectedPoint],
  );

  // On narrow screens the world sits below the controls, so bring it into view once it is ready.
  const mainRef = useRef<HTMLElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const generateButtonRef = useRef<HTMLButtonElement | null>(null);
  // Generate world is disabled while composing, which drops keyboard focus to the page. When it
  // finishes and focus is still lost, move it to the new world (whose label explains the arrow
  // keys), or back to the button if generation failed. Focus the user moved elsewhere stays put.
  const wasGenerating = useRef(false);
  useEffect(() => {
    if (studio.generating) {
      wasGenerating.current = true;
      return;
    }
    if (!wasGenerating.current) return;
    wasGenerating.current = false;
    const active = document.activeElement;
    if (active && active !== document.body && !(active as HTMLButtonElement).disabled) return;
    (worldRef.current ?? generateButtonRef.current)?.focus();
  }, [studio.generating]);

  const generateWorld = useCallback(async () => {
    await studio.generate();
    const narrow = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches;
    if (narrow && useStudio.getState().mapping) mainRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [studio]);

  return (
    <div className="flex min-h-screen flex-col md:h-screen">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 md:px-5">
        <h1 className="sr-only">AuroraSense Studio</h1>
        <Link to="/" className="whitespace-nowrap font-display text-sm">
          aurora<span className="aurora-text">sense</span>
          <span className="ml-3 text-xs text-dim">studio</span>
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 whitespace-nowrap text-sm">
          <span className="rounded-full border border-line px-3 py-1 text-xs uppercase tracking-wider text-dim">
            {user?.tier}
          </span>
          {user?.tier === 'free' && (
            <button className="btn-primary !py-1.5 text-xs" onClick={() => void upgrade('pro')}>
              Upgrade to Pro
            </button>
          )}
          {hasProfile ? (
            <Link to="/onboarding" className="text-dim hover:text-ink" title="Retune your synesthetic profile">
              Retune profile
            </Link>
          ) : (
            <Link
              to="/onboarding"
              className="text-aurora hover:text-ink"
              title="Answer 15 questions so colors, shapes and sound are tuned to you"
            >
              Take the quiz
            </Link>
          )}
          <Link to="/account" className="text-dim hover:text-ink">
            Account
          </Link>
          <button className="text-dim hover:text-ink" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Sidebar */}
        <aside className="flex w-full shrink-0 flex-col gap-5 border-b border-line p-4 md:w-72 md:overflow-y-auto md:border-r md:border-b-0">
          <section
            data-testid="data-drop-zone"
            onDragEnter={onDragEnter}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            className={`-m-2 rounded-xl p-2 transition-colors ${
              dragActive ? 'bg-panel-2 outline-dashed outline-2 outline-aurora' : ''
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs uppercase tracking-widest text-dim">Data sources</h2>
              {studio.uploadsRemaining !== null && (
                <span className="text-xs text-dim">{studio.uploadsRemaining} left this month</span>
              )}
            </div>
            <input ref={fileInput} type="file" accept=".csv,.xlsx,.json,.txt,.md" className="hidden" onChange={onFile} />
            <button
              ref={uploadButtonRef}
              className="btn-ghost w-full"
              onClick={() => fileInput.current?.click()}
              disabled={uploading || atUploadLimit}
              aria-describedby={atUploadLimit ? 'upload-limit' : undefined}
            >
              {uploading ? 'Parsing…' : 'Upload CSV · Excel · JSON · text'}
            </button>
            {atUploadLimit ? (
              <div id="upload-limit" data-testid="upload-limit" className="mt-2 rounded-lg bg-panel-2 p-3 text-xs text-dim">
                <p>
                  You have used all your uploads this month. The count starts over on {nextResetLabel()}. Your
                  existing datasets still work.
                </p>
                {user?.tier === 'free' && (
                  <button className="mt-2 text-aurora hover:underline" onClick={() => void upgrade('pro')}>
                    Upgrade to Pro for unlimited uploads
                  </button>
                )}
              </div>
            ) : (
              <p className="mt-1 text-center text-xs text-dim" aria-live="polite">
                {dragActive ? 'Release to upload' : 'or drop a file here'}
              </p>
            )}
            <button
              ref={pasteToggleRef}
              className="mt-2 w-full text-xs text-dim hover:text-ink"
              aria-expanded={pasteOpen}
              aria-controls="paste-panel"
              onClick={() => (pasteOpen ? closePaste() : setPasteOpen(true))}
              disabled={uploading || (atUploadLimit && !pasteOpen)}
            >
              {pasteOpen ? 'Close paste panel' : 'Or paste data'}
            </button>
            {pasteOpen && (
              <form
                id="paste-panel"
                aria-label="Paste data"
                className="card mt-2 space-y-2 p-3 text-xs"
                onSubmit={(e) => void onPasteSubmit(e)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') closePaste();
                }}
              >
                <label className="block">
                  <span className="mb-1 block text-dim">Data</span>
                  <textarea
                    ref={pasteTextRef}
                    autoFocus
                    rows={6}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={'month,revenue\nJan,120\nFeb,95'}
                    aria-invalid={pasteError ? true : undefined}
                    aria-describedby={pasteError ? 'paste-hint paste-error' : 'paste-hint'}
                    className="w-full rounded-lg border border-line bg-panel-2 p-2 font-mono text-xs text-ink"
                  />
                </label>
                <p id="paste-hint" className="text-dim">
                  Copy cells straight from Excel or Google Sheets, or paste CSV, JSON or plain text. Commas,
                  semicolons, tabs and pipes all work as separators.
                </p>
                {pasteError && (
                  <p id="paste-error" role="alert" className="text-magenta">
                    {pasteError}
                  </p>
                )}
                <label className="block">
                  <span className="mb-1 block text-dim">Format</span>
                  <select
                    value={pasteFormat}
                    onChange={(e) => setPasteFormat(e.target.value as 'auto' | PasteFormat)}
                    className="w-full rounded-lg border border-line bg-panel-2 p-2 text-ink"
                  >
                    <option value="auto">Detect ({FORMAT_LABEL[detectedFormat]})</option>
                    <option value="csv">CSV</option>
                    <option value="json">JSON</option>
                    <option value="text">Plain text</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-dim">Name (optional)</span>
                  <input
                    value={pasteName}
                    maxLength={120}
                    onChange={(e) => setPasteName(e.target.value)}
                    placeholder="Pasted data"
                    className="w-full rounded-lg border border-line bg-panel-2 p-2 text-ink"
                  />
                </label>
                <button type="submit" className="btn-primary w-full !py-1.5" disabled={uploading || atUploadLimit}>
                  {uploading ? 'Parsing…' : 'Add pasted data'}
                </button>
              </form>
            )}
            <ul ref={datasetListRef} className="mt-3 space-y-1">
              {studio.datasets.map((d) =>
                confirmingId === d.id ? (
                  <li key={d.id}>
                    <div
                      role="group"
                      aria-label={`Confirm delete ${d.name}`}
                      className="rounded-lg bg-panel-2 px-3 py-2 text-sm"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') cancelDelete();
                      }}
                    >
                      <p className="truncate text-ink">Delete "{d.name}"? This cannot be undone.</p>
                      <div className="mt-2 flex gap-2">
                        <button
                          className="rounded px-2 py-1 text-xs text-magenta hover:underline disabled:opacity-50"
                          onClick={() => void confirmDelete(d.id, d.name)}
                          disabled={deleting}
                        >
                          {deleting ? 'Deleting…' : 'Delete'}
                        </button>
                        <button
                          ref={cancelRef}
                          className="rounded px-2 py-1 text-xs text-dim hover:text-ink"
                          onClick={cancelDelete}
                          disabled={deleting}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </li>
                ) : (
                  <li key={d.id} className="group flex items-center gap-2">
                    <button
                      onClick={() => studio.selectDataset(d.id)}
                      aria-pressed={d.id === studio.activeDatasetId}
                      className={`flex-1 truncate rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                        d.id === studio.activeDatasetId ? 'bg-panel-2 text-ink' : 'text-dim hover:text-ink'
                      }`}
                      title={`${rowLabel(d.rowCount)} · ${columnLabel(d.columns.length)}`}
                    >
                      {d.name}
                      <span className="ml-2 text-xs text-dim">{rowLabel(d.rowCount)}</span>
                    </button>
                    <button
                      ref={(el) => {
                        if (el) deleteButtons.current.set(d.id, el);
                        else deleteButtons.current.delete(d.id);
                      }}
                      aria-label={`Delete ${d.name}`}
                      onClick={() => setConfirmingId(d.id)}
                      className="rounded p-1 text-dim opacity-0 hover:text-magenta focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      ✕
                    </button>
                  </li>
                ),
              )}
              {!studio.datasets.length && (
                <li className="px-1 py-2 text-xs leading-relaxed text-dim">
                  No data yet. Upload any CSV, Excel workbook (.xlsx), JSON array, or plain text. AuroraSense detects the columns and
                  builds your first world.
                </li>
              )}
            </ul>
          </section>

          <section>
            <h2 id="environments-heading" className="mb-2 text-xs uppercase tracking-widest text-dim">
              Environments
            </h2>
            <div role="group" aria-labelledby="environments-heading" className="space-y-1">
              {studio.environments.map((env) => (
                <button
                  key={env.id}
                  // Locked environments stay focusable so keyboard and screen reader users
                  // reach them and hear why they cannot be picked.
                  aria-disabled={env.available ? undefined : true}
                  aria-describedby={`env-desc-${env.id}`}
                  onClick={() => {
                    if (!env.available) {
                      setNotice(`${env.label} is available on Pro.`);
                      return;
                    }
                    studio.selectEnvironment(env.id as EnvironmentId);
                  }}
                  aria-pressed={env.id === studio.activeEnvironment}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    env.id === studio.activeEnvironment
                      ? 'bg-panel-2 text-ink'
                      : env.available
                        ? 'text-dim hover:text-ink'
                        : 'cursor-not-allowed text-dim'
                  }`}
                  title={env.available ? env.description : 'Available on Pro'}
                >
                  {env.label}
                  {!env.available && <span className="ml-2 text-xs">Pro only</span>}
                </button>
              ))}
            </div>
            {/* Read as each environment button's description; hidden text still counts for aria-describedby. */}
            <div hidden>
              {studio.environments.map((env) => (
                <span key={env.id} id={`env-desc-${env.id}`}>
                  {env.description}
                </span>
              ))}
            </div>
          </section>

          <button
            ref={generateButtonRef}
            className="btn-primary w-full"
            disabled={!studio.activeDatasetId || studio.generating}
            onClick={() => void generateWorld()}
          >
            {studio.generating ? 'Composing your world…' : 'Generate world'}
          </button>

          {activeDataset && (
            <section className="card p-3 text-xs leading-relaxed text-dim">
              <p className="mb-1 font-medium text-ink">{activeDataset.name}</p>
              <p>
                {rowLabel(activeDataset.rowCount)} · {columnLabel(activeDataset.columns.length)}
              </p>
              {studio.mapping?.stats && studio.mapping.points.length < studio.mapping.stats.rowCount && (
                <p className="mt-1" data-testid="sample-note">
                  The world shows {studio.mapping.points.length.toLocaleString('en-US')} of{' '}
                  {rowLabel(studio.mapping.stats.rowCount)}, evenly spaced from first to last.
                </p>
              )}
              <p className="mt-1">
                {activeDataset.columns
                  .slice(0, 6)
                  .map((c) => `${c.name} (${c.kind})`)
                  .join(' · ')}
              </p>
            </section>
          )}
        </aside>

        {/* Canvas */}
        <main id="main" ref={mainRef} className="relative min-h-[70vh] min-w-0 flex-1 md:min-h-0">
          {studio.mapping ? (
            <div
              ref={worldRef}
              className="absolute inset-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-aurora"
              tabIndex={0}
              role="group"
              aria-label="Data world. Use the arrow keys to step through points and hear each note."
              onKeyDown={onSceneKey}
            >
              <SceneRoot
                mapping={studio.mapping}
                onPointClick={(p) => void playPoint(p)}
                onCanvasReady={(c) => (canvasRef.current = c)}
                calm={calm}
              />
            </div>
          ) : (
            <div className="grid h-full place-items-center px-8 text-center">
              <div>
                <p className="font-display text-xl font-light text-dim">
                  {studio.datasets.length ? 'Pick a dataset and an environment, then generate.' : 'Upload a file to begin.'}
                </p>
                <p className="mx-auto mt-3 max-w-md text-sm text-dim">
                  Tap or click any point in the world, or use the arrow keys, to hear its note. Height and pitch follow your primary metric;
                  color follows your categories.
                </p>
              </div>
            </div>
          )}
          {selected && (
            <div className="absolute top-4 left-4 card px-4 py-3 text-sm">
              <p className="font-medium">{selected.label}</p>
              <p className="text-xs text-dim">
                {typeof selected.value === 'number' && (
                  <>
                    {studio.mapping?.dimensions?.y || 'value'} {readableNumber(selected.value)} ·{' '}
                  </>
                )}
                {selected.category && selected.category !== selected.label && <>{selected.category} · </>}
                note {selected.note}
              </p>
            </div>
          )}
          {studio.liveTick && liveOn && (
            <div className="absolute top-4 right-4 card px-4 py-3 text-xs text-dim">
              <p className="mb-1 flex items-center gap-2 text-ink">
                <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-aurora motion-safe:animate-pulse" /> live
              </p>
              {Object.entries(studio.liveTick.values)
                .slice(0, 4)
                .map(([k, v]) => (
                  <p key={k}>
                    {k}: {v}
                  </p>
                ))}
            </div>
          )}
        </main>
      </div>

      {/* Bottom panel */}
      <footer className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm">
        <button className="btn-ghost !py-1.5" disabled={!studio.mapping} onClick={() => void toggle()}>
          <span aria-hidden="true">{playing ? '⏸ ' : '▶ '}</span>
          {playing ? 'Pause sonification' : 'Play the data'}
        </button>
        <button
          className={`btn-ghost !py-1.5 ${liveOn ? 'border-aurora/70' : ''}`}
          disabled={!activeDataset}
          aria-pressed={isFree ? undefined : liveOn}
          onClick={() => {
            if (isFree) {
              setNotice('Real-time streams are a Pro feature.');
              return;
            }
            // Turning on is announced once the connection is made; turning off is immediate.
            if (liveOn) setNotice('Live data off.');
            setLiveOn((v) => !v);
          }}
          title={isFree ? 'Available on Pro' : 'Simulated live feed from this dataset'}
        >
          <span aria-hidden="true">{liveOn ? '◉ ' : '○ '}</span>
          {liveOn ? 'Live on' : 'Go live'}
          {isFree && <span className="ml-2 text-xs text-dim">Pro only</span>}
        </button>
        <button
          className="btn-ghost !py-1.5"
          disabled={!studio.mapping?.points.length}
          onClick={() => stepPoint(-1)}
          aria-label="Previous point"
        >
          <span aria-hidden="true">◀ </span>Point
        </button>
        <button
          className="btn-ghost !py-1.5"
          disabled={!studio.mapping?.points.length}
          onClick={() => stepPoint(1)}
          aria-label="Next point"
        >
          Point<span aria-hidden="true"> ▶</span>
        </button>
        {!systemReducedMotion && (
          <button
            className={`btn-ghost !py-1.5 ${calm ? 'border-aurora/70' : ''}`}
            aria-pressed={calm}
            onClick={toggleCalm}
            title="Stop the drifting and pulsing. Orbit, points and sound still work."
          >
            Calm scene
          </button>
        )}
        <span aria-hidden="true" className="mx-2 h-5 w-px bg-line" />
        <button className="btn-ghost !py-1.5" disabled={!studio.mapping} onClick={exportPng}>
          Export image
        </button>
        <button
          className="btn-ghost !py-1.5"
          disabled={!studio.mapping}
          onClick={toggleRecord}
          title={isFree ? 'Available on Pro' : undefined}
        >
          <span aria-hidden="true">{recording ? '■ ' : '● '}</span>
          {recording ? 'Stop recording' : 'Record video'}
          {isFree && <span className="ml-2 text-xs text-dim">Pro only</span>}
        </button>
        {/* While the data plays, the label changes on every note. Show it, but keep it out of the
            live region so screen readers hear "Playing the data." once instead of every label. */}
        <div className="min-w-0 flex-1 break-words text-right text-xs text-dim">
          <span role="status" aria-live="polite" className={nowPlayingLabel !== null ? 'sr-only' : undefined}>
            <span key={noticeState.seq}>
              {playing ? 'Playing the data.' : (studio.error ?? notice ?? studio.mapping?.narrative ?? '')}
            </span>
          </span>
          {nowPlayingLabel !== null && <span aria-hidden="true">playing: {nowPlayingLabel}</span>}
        </div>
      </footer>
    </div>
  );
}
