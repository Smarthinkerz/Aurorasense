// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { SynestheticMapping } from '../types';

// The 3D scene, audio engine and socket are replaced so the test runs in a plain DOM
// and nothing leaves the process.
vi.mock('../three/SceneRoot', () => ({
  SceneRoot: ({ onCanvasReady, calm }: { onCanvasReady: (c: HTMLCanvasElement) => void; calm?: boolean }) => (
    <canvas data-testid="scene" data-calm={String(Boolean(calm))} ref={(c) => c && onCanvasReady(c)} />
  ),
}));
const sonic = vi.hoisted(() => ({ playPoint: vi.fn(), playing: false, cursor: null as number | null }));
vi.mock('../audio/useSonification', () => ({
  useSonification: () => ({ playing: sonic.playing, cursor: sonic.cursor, toggle: vi.fn(), playPoint: sonic.playPoint }),
}));
vi.mock('socket.io-client', () => ({ io: vi.fn() }));

import Studio from '../pages/Studio';
import { useAuth, useStudio } from '../store';
import { CALM_SCENE_KEY, REDUCED_MOTION_QUERY } from '../lib/motion';

const fetchMock = vi.fn();

const dataset = {
  id: 'd1',
  name: 'sales.csv',
  sourceType: 'csv',
  live: false,
  rowCount: 3,
  columns: [{ name: 'amount', kind: 'numeric', nullCount: 0 }],
  createdAt: '2026-11-30T00:00:00Z',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Routes each request by method and path. Unknown requests fail the test loudly. */
function route(handlers: Record<string, (init?: RequestInit) => Response>) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    const h = handlers[key];
    if (!h) throw new Error(`Unexpected request: ${key}`);
    return h(init);
  });
}

const baseHandlers = {
  'GET /api/datasets': () => json({ datasets: [dataset], uploadsRemaining: 4, tier: null }),
  'GET /api/mappings/environments': () => json({ environments: [] }),
  'POST /api/analytics/events': () => json({ ok: true }),
};

const initialStudio = useStudio.getState();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useStudio.setState(initialStudio, true);
  useAuth.setState({ user: { id: 'u1', email: 'a@example.com', name: 'A', tier: 'free' } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderStudio() {
  return render(
    <MemoryRouter>
      <Studio />
    </MemoryRouter>,
  );
}

describe('Studio', () => {
  it('names the page with a level one heading and has one main landmark', async () => {
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('AuroraSense Studio');
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('lists datasets and lets keyboard users reach the delete button', async () => {
    route(baseHandlers);
    renderStudio();
    const del = await screen.findByRole('button', { name: 'Delete sales.csv' });
    // `hidden` is display:none, which removes the button from the tab order.
    expect(del.className.split(/\s+/)).not.toContain('hidden');
    expect(screen.getByText('4 left this month')).toBeTruthy();
  });

  it('spells out the row count in the dataset list', async () => {
    route({
      ...baseHandlers,
      'GET /api/datasets': () =>
        json({
          datasets: [dataset, { ...dataset, id: 'd9', name: 'one.csv', rowCount: 1 }],
          uploadsRemaining: 4,
          tier: null,
        }),
    });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    expect(screen.getByTitle('3 rows · 1 column').textContent).toBe('sales.csv3 rows');
    expect(screen.getByTitle('1 row · 1 column').textContent).toBe('one.csv1 row');
  });

  it('asks for confirmation before deleting, then deletes through the API', async () => {
    route({ ...baseHandlers, 'DELETE /api/datasets/d1': () => json({ deleted: true }) });
    renderStudio();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete sales.csv' }));
    // Nothing is deleted yet, and focus starts on the safe choice.
    const group = screen.getByRole('group', { name: 'Confirm delete sales.csv' });
    expect(group.textContent).toContain('This cannot be undone.');
    expect(document.activeElement?.textContent).toBe('Cancel');
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false);
    // The confirmation stays a list item, so the dataset list keeps valid list semantics.
    expect(group.tagName).not.toBe('LI');
    expect(group.parentElement?.tagName).toBe('LI');

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Confirm delete sales.csv' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Delete sales.csv' })).toBeNull();
    expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/datasets/d1' && i?.method === 'DELETE')).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('"sales.csv" deleted.');
    expect(document.activeElement?.textContent).toContain('Upload');
  });

  it('cancels with the Cancel button or Escape and keeps the dataset', async () => {
    route(baseHandlers);
    renderStudio();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete sales.csv' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: /Confirm delete/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete sales.csv' }));
    fireEvent.keyDown(screen.getByRole('group', { name: 'Confirm delete sales.csv' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: /Confirm delete/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete sales.csv' })).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false);
  });

  it('shows the error and keeps the dataset when the delete fails', async () => {
    route({ ...baseHandlers, 'DELETE /api/datasets/d1': () => json({ error: 'Dataset not found.' }, 404) });
    renderStudio();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete sales.csv' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Dataset not found.'));
    expect(screen.getByRole('group', { name: 'Confirm delete sales.csv' })).toBeTruthy();
  });

  it('announces the upload result, including when rows were trimmed', async () => {
    route({
      ...baseHandlers,
      'POST /api/datasets': () => json({ dataset: { ...dataset, id: 'd2', name: 'big.csv', rowCount: 50 }, truncated: true }),
    });
    const { container } = renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['a,b\n1,2\n'], 'big.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toContain('the first 50 rows were kept'));
  });

  it.each([
    [2, 'The other sheet was not read.'],
    [4, 'The other 3 sheets were not read.'],
  ])('says only the first sheet of a workbook with %i sheets was read', async (count, skipped) => {
    route({
      ...baseHandlers,
      'POST /api/datasets': () =>
        json({ dataset: { ...dataset, id: 'd4', name: 'Budget', rowCount: 12 }, truncated: false, sheets: { read: 'Q1', count } }),
    });
    const { container } = renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['PK'], 'Budget.xlsx')] } });
    const status = await screen.findByRole('status');
    await waitFor(() =>
      expect(status.textContent).toBe(
        `"Budget" parsed: 12 rows. Only the first sheet, "Q1", was read. ${skipped} To use another sheet, move it to the first position in Excel or export it as CSV.`,
      ),
    );
    expect(status.textContent).not.toMatch(/[\u2013\u2014]| - /);
  });

  it('adds no sheet note for a workbook with one sheet', async () => {
    route({
      ...baseHandlers,
      'POST /api/datasets': () =>
        json({ dataset: { ...dataset, id: 'd5', name: 'Single', rowCount: 3 }, truncated: false, sheets: { read: 'Sheet1', count: 1 } }),
    });
    const { container } = renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['PK'], 'Single.xlsx')] } });
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toBe('"Single" parsed: 3 rows.'));
  });

  it.each([
    [{ kept: 200, found: 1350 }, '"Notes" parsed: the 200 most used words were kept out of 1,350 different words.'],
    [{ kept: 200, found: 200 }, '"Notes" parsed: 200 rows.'],
  ])('says when a text upload left words out: %j', async (words, message) => {
    route({
      ...baseHandlers,
      'POST /api/datasets': () =>
        json({ dataset: { ...dataset, id: 'd6', name: 'Notes', rowCount: 200 }, truncated: false, words }),
    });
    const { container } = renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['words'], 'Notes.txt', { type: 'text/plain' })] } });
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toBe(message));
  });

  it('groups thousands in the trimmed upload message', async () => {
    route({
      ...baseHandlers,
      'POST /api/datasets': () => json({ dataset: { ...dataset, id: 'd3', name: 'huge.csv', rowCount: 12500 }, truncated: true }),
    });
    const { container } = renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['a,b\n1,2\n'], 'huge.csv', { type: 'text/csv' })] } });
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toContain('the first 12,500 rows were kept'));
  });

  it.each([
    [415, 'FILE_TYPE', 'That file type is not supported. Upload a .csv, .xlsx, .json, .txt or .md file.', 'chart.xlsx'],
    [422, 'BINARY', 'That file looks binary. Export it as CSV or JSON and upload again.', 'data.csv'],
  ])('shows the server message when a file upload is rejected (%i %s)', async (status, code, message, fileName) => {
    route({ ...baseHandlers, 'POST /api/datasets': () => json({ error: message, code }, status) });
    const { container } = renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['\u0000\u0001'], fileName)] } });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(message));
    // The upload control is usable again and the file input is cleared for a retry.
    expect(input.value).toBe('');
    const uploadButton = screen.getByRole('button', { name: 'Upload CSV · Excel · JSON · text' }) as HTMLButtonElement;
    expect(uploadButton.disabled).toBe(false);
    expect(useStudio.getState().activeDatasetId).not.toBe('d2');
    // Focus comes back to the upload button, which was disabled while parsing.
    await waitFor(() => expect(document.activeElement).toBe(uploadButton));
  });

  function dropData(files: File[], types = ['Files']) {
    return { dataTransfer: { files, types, dropEffect: 'none' } };
  }

  it('uploads a file dropped on the data sources panel and highlights the zone while dragging', async () => {
    let sent: FormData | undefined;
    route({
      ...baseHandlers,
      'POST /api/datasets': (init) => {
        sent = init?.body as FormData;
        return json({ dataset: { ...dataset, id: 'd2', name: 'weather', rowCount: 2 } });
      },
    });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const zone = screen.getByTestId('data-drop-zone');
    expect(zone.textContent).toContain('or drop a file here');

    const file = new File(['city,temp\nMuscat,31\n'], 'weather.csv', { type: 'text/csv' });
    fireEvent.dragEnter(zone, dropData([file]));
    expect(zone.textContent).toContain('Release to upload');
    fireEvent.dragOver(zone, dropData([file]));
    fireEvent.drop(zone, dropData([file]));

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('"weather" parsed: 2 rows.'));
    expect((sent?.get('file') as File).name).toBe('weather.csv');
    expect(zone.textContent).toContain('or drop a file here');
    expect(useStudio.getState().activeDatasetId).toBe('d2');
  });

  it('asks for one file at a time and ignores drags that carry no files', async () => {
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const zone = screen.getByTestId('data-drop-zone');

    fireEvent.dragEnter(zone, dropData([], ['text/plain']));
    expect(zone.textContent).toContain('or drop a file here');
    fireEvent.drop(zone, dropData([], ['text/plain']));

    const a = new File(['a\n1\n'], 'a.csv');
    const b = new File(['b\n2\n'], 'b.csv');
    fireEvent.drop(zone, dropData([a, b]));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Drop one file at a time.'));
    // Neither the file free drag nor the two file drop reached the upload endpoint.
    const uploads = fetchMock.mock.calls.filter(
      ([url, init]) => url === '/api/datasets' && (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(uploads).toHaveLength(0);
  });

  it('explains dropped folders and empty files without uploading them', async () => {
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const zone = screen.getByTestId('data-drop-zone');

    const folder = new File([''], 'exports');
    fireEvent.drop(zone, {
      dataTransfer: {
        files: [folder],
        types: ['Files'],
        items: [{ webkitGetAsEntry: () => ({ isDirectory: true }) }],
        dropEffect: 'none',
      },
    });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Folders cannot be uploaded. Drop a single file from inside the folder.',
      ),
    );

    fireEvent.drop(zone, dropData([new File([''], 'blank.csv')]));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('"blank.csv" is empty. Choose a file that has data in it.'),
    );
    const uploads = fetchMock.mock.calls.filter(
      ([url, init]) => url === '/api/datasets' && (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(uploads).toHaveLength(0);
  });

  it('shows the server message when a dropped file is rejected', async () => {
    const message = 'That file type is not supported. Upload a .csv, .xlsx, .json, .txt or .md file.';
    route({ ...baseHandlers, 'POST /api/datasets': () => json({ error: message, code: 'FILE_TYPE' }, 415) });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const zone = screen.getByTestId('data-drop-zone');
    fireEvent.drop(zone, dropData([new File(['x'], 'chart.xlsx')]));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(message));
    const uploadButton = screen.getByRole('button', { name: 'Upload CSV · Excel · JSON · text' }) as HTMLButtonElement;
    expect(uploadButton.disabled).toBe(false);
  });

  it('marks video capture and live streams as Pro only for free users and explains without recording', async () => {
    route(baseHandlers);
    const recorder = vi.fn();
    vi.stubGlobal('MediaRecorder', recorder);
    const { io } = await import('socket.io-client');
    vi.mocked(io).mockClear();
    const mapping = { environment: 'datascape', points: [], narrative: 'A calm world.' } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    await screen.findByTestId('scene');

    const record = screen.getByRole('button', { name: 'Record video Pro only' });
    expect(record.getAttribute('title')).toBe('Available on Pro');
    fireEvent.click(record);
    expect(screen.getByRole('status').textContent).toBe('Video capture is a Pro feature. Image export is free.');
    expect(recorder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Go live Pro only' }));
    expect(screen.getByRole('status').textContent).toBe('Real-time streams are a Pro feature.');
    expect(io).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Go live Pro only' })).toBeTruthy();
  });

  it('announces the same message again when a Pro only control is pressed twice', async () => {
    route(baseHandlers);
    vi.stubGlobal('MediaRecorder', vi.fn());
    const mapping = { environment: 'datascape', points: [], narrative: 'A calm world.' } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    await screen.findByTestId('scene');

    const status = screen.getByRole('status');
    const record = screen.getByRole('button', { name: 'Record video Pro only' });
    fireEvent.click(record);
    const first = status.firstElementChild;
    expect(first?.textContent).toBe('Video capture is a Pro feature. Image export is free.');
    fireEvent.click(record);
    // Same words, but a new node in the live region, so screen readers say it again.
    expect(status.textContent).toBe('Video capture is a Pro feature. Image export is free.');
    expect(status.firstElementChild).not.toBe(first);
    expect(status.children).toHaveLength(1);
  });

  it('exports the world as a PNG named after the environment and says so once', async () => {
    route(baseHandlers);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA');
    const clicks: { download: string; href: string }[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ download: this.download, href: this.href });
    });
    onTestFinished(() => {
      toDataURL.mockRestore();
      click.mockRestore();
    });
    const mapping = { environment: 'datascape', points: [], narrative: 'A calm world.' } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping, activeEnvironment: 'datascape' }));
    await screen.findByTestId('scene');

    const exportButton = screen.getByRole('button', { name: 'Export image' });
    exportButton.focus();
    fireEvent.click(exportButton);
    expect(clicks).toEqual([{ download: 'aurorasense-datascape.png', href: 'data:image/png;base64,AA' }]);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Image exported.');
    expect(document.activeElement).toBe(exportButton);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/analytics/events' && i?.body?.includes('export_png'))).toBe(true),
    );
  });

  it('tells Pro users when the browser cannot record video', async () => {
    route(baseHandlers);
    useAuth.setState({ user: { id: 'u1', email: 'a@example.com', name: 'A', tier: 'pro' } });
    // A browser without WebM or MP4 recording, like older Safari.
    vi.stubGlobal('MediaRecorder', Object.assign(vi.fn(), { isTypeSupported: () => false }));
    const mapping = { environment: 'datascape', points: [], narrative: 'A calm world.' } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    const canvas = (await screen.findByTestId('scene')) as HTMLCanvasElement;
    canvas.captureStream = vi.fn() as unknown as HTMLCanvasElement['captureStream'];

    fireEvent.click(screen.getByRole('button', { name: 'Record video' }));
    expect(screen.getByRole('status').textContent).toBe(
      'This browser cannot record video. Try Chrome, Edge or Firefox, or use Export image.',
    );
    expect(screen.getByRole('button', { name: 'Record video' })).toBeTruthy();
    expect(canvas.captureStream).not.toHaveBeenCalled();
  });

  it('records the canvas for Pro users in a supported format and saves it when stopped', async () => {
    route(baseHandlers);
    useAuth.setState({ user: { id: 'u1', email: 'a@example.com', name: 'A', tier: 'pro' } });
    const stopTrack = vi.fn();
    type FakeStream = { getTracks: () => { stop: () => void }[] };
    const fakeStream: FakeStream = { getTracks: () => [{ stop: stopTrack }] };
    let instance: {
      mimeType: string;
      state: string;
      stream: FakeStream;
      ondataavailable: ((e: { data: Blob }) => void) | null;
      onstop: (() => void) | null;
      start: () => void;
      stop: () => void;
    } | null = null;
    class FakeRecorder {
      static isTypeSupported = (t: string) => t === 'video/mp4';
      state = 'inactive';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor(
        public stream: FakeStream,
        opts: { mimeType: string },
      ) {
        instance = Object.assign(this, { mimeType: opts.mimeType });
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['frames'], { type: 'video/mp4' }) });
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    const createUrl = vi.fn(() => 'blob:video');
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const clicks: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    });

    const mapping = { environment: 'datascape', points: [], narrative: 'A calm world.' } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    const canvas = (await screen.findByTestId('scene')) as HTMLCanvasElement;
    canvas.captureStream = vi.fn(() => fakeStream) as unknown as HTMLCanvasElement['captureStream'];

    fireEvent.click(screen.getByRole('button', { name: 'Record video' }));
    expect(instance!.mimeType).toBe('video/mp4');
    expect(screen.getByRole('status').textContent).toBe('Recording. Press Stop recording to save the video.');

    fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Video saved.'));
    expect(clicks).toEqual(['aurorasense-datascape.mp4']);
    expect(stopTrack).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Record video' })).toBeTruthy();
    click.mockRestore();
  });

  it('stacks the controls above the world on phones and scrolls the new world into view', async () => {
    const mapping = { environment: 'datascape', points: [{ id: 1, label: 'A', note: 'C4' }], narrative: 'x' };
    route({ ...baseHandlers, 'POST /api/mappings/generate': () => json({ mapping }) });
    const scroll = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = original;
    });
    let narrow = true;
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: narrow && q === '(max-width: 767px)' }));
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });

    // One column on small screens, sidebar beside the world from the md breakpoint.
    const main = screen.getByRole('main');
    const columns = main.parentElement!.className.split(/\s+/);
    expect(columns).toEqual(expect.arrayContaining(['flex-col', 'md:flex-row']));
    expect(screen.getByRole('complementary').className.split(/\s+/)).toEqual(
      expect.arrayContaining(['w-full', 'md:w-72']),
    );

    act(() => useStudio.setState({ activeDatasetId: 'd1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate world' }));
    await screen.findByTestId('scene');
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll.mock.contexts[0]).toBe(main);

    narrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Generate world' }));
    await waitFor(() => expect(useStudio.getState().generating).toBe(false));
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('moves lost keyboard focus to the new world after Generate world, or back to the button when it fails', async () => {
    const mapping = { environment: 'datascape', points: [{ id: 1, label: 'A', note: 'C4' }], narrative: 'x' };
    let fail = false;
    route({
      ...baseHandlers,
      'POST /api/mappings/generate': () => (fail ? json({ error: 'Could not generate the scene.' }, 500) : json({ mapping })),
    });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ activeDatasetId: 'd1' }));

    // Browsers drop focus to the page body when the focused button becomes disabled, so the
    // click starts with focus on the body here (happy-dom keeps focus on disabled buttons).
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole('button', { name: 'Generate world' }));
    const world = await screen.findByRole('group', { name: /^Data world\./ });
    await waitFor(() => expect(document.activeElement).toBe(world));

    // Focus the user moved somewhere else stays there.
    const play = screen.getByRole('button', { name: 'Play the data' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate world' }));
    play.focus();
    await waitFor(() => expect(useStudio.getState().generating).toBe(false));
    expect(document.activeElement).toBe(play);

    // A failed generation with no world returns focus to the button.
    act(() => useStudio.setState({ mapping: null }));
    fail = true;
    act(() => play.blur());
    fireEvent.click(screen.getByRole('button', { name: 'Generate world' }));
    await waitFor(() => expect(useStudio.getState().generating).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Generate world' })));
  });

  it('shows the upgrade button only on the free tier and starts checkout for Pro', async () => {
    let checkoutBody: unknown = null;
    route({
      ...baseHandlers,
      'POST /api/billing/checkout': (init) => {
        checkoutBody = JSON.parse(String(init?.body));
        return json({ error: 'Checkout failed.' }, 500);
      },
    });
    renderStudio();
    fireEvent.click(await screen.findByRole('button', { name: 'Upgrade to Pro' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Checkout failed.'));
    expect(checkoutBody).toEqual({ tier: 'pro' });

    cleanup();
    useAuth.setState({ user: { id: 'u1', email: 'a@example.com', name: 'A', tier: 'pro' } });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    expect(screen.queryByRole('button', { name: 'Upgrade to Pro' })).toBeNull();
  });

  it('steps through points with the keyboard and the point buttons, playing and announcing each', async () => {
    route(baseHandlers);
    sonic.playPoint.mockClear();
    const pts = [
      { id: 10, label: 'North', note: 'C4' },
      { id: 11, label: 'South', note: 'E4' },
      { id: 12, label: 'East', note: 'G4' },
    ];
    const mapping = { environment: 'datascape', points: pts, narrative: 'A calm world.' } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping, selectedPoint: null }));
    const world = await screen.findByRole('group', { name: /arrow keys/ });
    expect(world.tabIndex).toBe(0);

    fireEvent.keyDown(world, { key: 'ArrowRight' });
    expect(useStudio.getState().selectedPoint).toBe(10);
    expect(sonic.playPoint).toHaveBeenLastCalledWith(pts[0]);
    expect(screen.getByRole('status').textContent).toBe('Point 1 of 3: North, note C4');

    fireEvent.keyDown(world, { key: 'ArrowLeft' });
    expect(useStudio.getState().selectedPoint).toBe(12);
    expect(screen.getByRole('status').textContent).toBe('Point 3 of 3: East, note G4');

    fireEvent.click(screen.getByRole('button', { name: 'Next point' }));
    expect(useStudio.getState().selectedPoint).toBe(10);
    fireEvent.click(screen.getByRole('button', { name: 'Next point' }));
    expect(useStudio.getState().selectedPoint).toBe(11);
    fireEvent.click(screen.getByRole('button', { name: 'Previous point' }));
    expect(useStudio.getState().selectedPoint).toBe(10);
    expect(sonic.playPoint).toHaveBeenCalledTimes(5);

    fireEvent.keyDown(world, { key: 'a' });
    expect(sonic.playPoint).toHaveBeenCalledTimes(5);
  });

  it('announces the value, its column and the category of each point, as the point card shows them', async () => {
    route(baseHandlers);
    const pts = [
      { id: 20, label: 'Muscat', note: 'C4', value: 34, category: 'Coastal' },
      { id: 21, label: 'Nizwa', note: 'E4', value: 1234.5678, category: null },
    ];
    const mapping = {
      environment: 'datascape',
      points: pts,
      narrative: 'A calm world.',
      dimensions: { x: null, y: 'temp', size: null, color: 'region', sound: 'temp', label: 'city' },
    } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping, selectedPoint: null }));
    const world = await screen.findByRole('group', { name: /arrow keys/ });

    fireEvent.keyDown(world, { key: 'ArrowRight' });
    expect(screen.getByRole('status').textContent).toBe('Point 1 of 2: Muscat, temp 34, Coastal, note C4');
    expect(screen.getByText(/temp 34/, { selector: 'p.text-xs' })).toBeTruthy();

    fireEvent.keyDown(world, { key: 'ArrowRight' });
    expect(screen.getByRole('status').textContent).toBe('Point 2 of 2: Nizwa, temp 1,234.57, note E4');
  });

  it('announces playback once instead of every point label', async () => {
    route(baseHandlers);
    sonic.playing = true;
    sonic.cursor = 11;
    onTestFinished(() => {
      sonic.playing = false;
      sonic.cursor = null;
    });
    const mapping = {
      environment: 'datascape',
      points: [
        { id: 10, label: 'North', note: 'C4' },
        { id: 11, label: 'South', note: 'E4' },
      ],
      narrative: 'A calm world.',
    } as unknown as SynestheticMapping;
    useStudio.setState({ mapping });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Playing the data.');
    expect(status.textContent).not.toContain('South');
    const visible = screen.getByText('playing: South');
    expect(visible.getAttribute('aria-hidden')).toBe('true');
  });

  it('disables the point buttons when there are no points', async () => {
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    expect((screen.getByRole('button', { name: 'Next point' }) as HTMLButtonElement).disabled).toBe(true);
    act(() => useStudio.setState({ mapping: { environment: 'datascape', points: [], narrative: '' } as unknown as SynestheticMapping }));
    expect((screen.getByRole('button', { name: 'Previous point' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says when the world shows a sample of the rows', async () => {
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ activeDatasetId: 'd1' }));
    expect(screen.queryByTestId('sample-note')).toBeNull();
    const mapping = (points: number, rowCount: number) =>
      ({
        environment: 'datascape',
        points: Array.from({ length: points }, (_, i) => ({ id: i, label: `R${i}`, note: 'C4' })),
        narrative: '',
        stats: { rowCount, numericColumns: 1, categoricalColumns: 0 },
      }) as unknown as SynestheticMapping;
    act(() => useStudio.setState({ mapping: mapping(500, 1200) }));
    expect(screen.getByTestId('sample-note').textContent).toBe('The world shows 500 of 1,200 rows, evenly spaced from first to last.');
    act(() => useStudio.setState({ mapping: mapping(3, 3) }));
    expect(screen.queryByTestId('sample-note')).toBeNull();
  });

  it('adds pasted data through the API with the detected format and an optional name', async () => {
    let sent: unknown = null;
    route({
      ...baseHandlers,
      'POST /api/datasets': (init) => {
        sent = JSON.parse(String(init?.body));
        return json({ dataset: { ...dataset, id: 'd3', name: 'Q1', rowCount: 2 }, truncated: false });
      },
    });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const toggle = screen.getByRole('button', { name: 'Or paste data' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    const form = screen.getByRole('form', { name: 'Paste data' });
    expect(within(form).getByLabelText('Data').getAttribute('aria-describedby')).toBe('paste-hint');
    expect(form.querySelector('#paste-hint')?.textContent).toMatch(/Excel or Google Sheets/);

    // Empty input never reaches the server.
    fireEvent.submit(form);
    const empty = within(form).getByRole('alert');
    expect(empty.textContent).toBe('Paste some data first.');
    const data = within(form).getByLabelText('Data');
    expect(data.getAttribute('aria-invalid')).toBe('true');
    expect(data.getAttribute('aria-describedby')).toBe(`paste-hint ${empty.id}`);
    expect(document.activeElement).toBe(data);
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST' && String(i?.body).includes('content'))).toBe(false);

    fireEvent.change(within(form).getByLabelText('Data'), { target: { value: 'month,revenue\nJan,120\nFeb,95' } });
    expect((within(form).getByLabelText('Format') as HTMLSelectElement).selectedOptions[0].textContent).toBe('Detect (CSV)');
    fireEvent.change(within(form).getByLabelText('Name (optional)'), { target: { value: '  Q1 ' } });
    fireEvent.submit(form);

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('"Q1" parsed: 2 rows.'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sent).toEqual({ content: 'month,revenue\nJan,120\nFeb,95', sourceType: 'csv', name: 'Q1' });
    expect(screen.queryByRole('form', { name: 'Paste data' })).toBeNull();
    expect(useStudio.getState().activeDatasetId).toBe('d3');
  });

  it('returns keyboard focus after a paste: to the paste button, or to the new dataset when that used the last upload', async () => {
    let remaining = 2;
    let added = 0;
    route({
      ...baseHandlers,
      'GET /api/datasets': () =>
        json({
          datasets: [dataset, ...Array.from({ length: added }, (_, i) => ({ ...dataset, id: `p${i}`, name: `Pasted ${i}` }))],
          uploadsRemaining: remaining,
          tier: null,
        }),
      'POST /api/datasets': () => {
        const res = { dataset: { ...dataset, id: `p${added}`, name: `Pasted ${added}` }, truncated: false };
        added += 1;
        remaining -= 1;
        return json(res);
      },
    });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    const paste = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Or paste data' }));
      const form = screen.getByRole('form', { name: 'Paste data' });
      fireEvent.change(within(form).getByLabelText('Data'), { target: { value: 'a,b\n1,2' } });
      fireEvent.submit(form);
      await waitFor(() => expect(screen.queryByRole('form', { name: 'Paste data' })).toBeNull());
    };

    await paste();
    const toggle = screen.getByRole('button', { name: 'Or paste data' });
    await waitFor(() => expect(document.activeElement).toBe(toggle));

    // The second paste uses the last free upload, so the paste button stays disabled.
    await paste();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Or paste data' }) as HTMLButtonElement).disabled).toBe(true));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Pasted 1/ })));
    expect(document.activeElement?.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the paste panel open and shows the server error when parsing fails', async () => {
    route({
      ...baseHandlers,
      'POST /api/datasets': () => json({ error: 'That content looks binary. Paste CSV, JSON or plain text.', code: 'BINARY' }, 422),
    });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    fireEvent.click(screen.getByRole('button', { name: 'Or paste data' }));
    const form = screen.getByRole('form', { name: 'Paste data' });
    fireEvent.change(within(form).getByLabelText('Format'), { target: { value: 'json' } });
    fireEvent.change(within(form).getByLabelText('Data'), { target: { value: 'x' } });
    fireEvent.submit(form);
    const alert = await within(form).findByRole('alert');
    expect(alert.textContent).toBe('That content looks binary. Paste CSV, JSON or plain text.');
    // Read once, inside the panel: the status line below does not repeat it.
    expect(screen.getByRole('status').textContent).not.toMatch(/looks binary/);
    const data = within(form).getByLabelText('Data');
    expect(data.getAttribute('aria-invalid')).toBe('true');
    expect(data.getAttribute('aria-describedby')).toBe('paste-hint paste-error');
    await waitFor(() => expect(document.activeElement).toBe(data));
    expect(screen.getByRole('form', { name: 'Paste data' })).toBeTruthy();

    fireEvent.keyDown(within(form).getByLabelText('Data'), { key: 'Escape' });
    expect(screen.queryByRole('form', { name: 'Paste data' })).toBeNull();

    // Opening the panel again starts clean.
    fireEvent.click(screen.getByRole('button', { name: 'Or paste data' }));
    const reopened = screen.getByRole('form', { name: 'Paste data' });
    expect(within(reopened).queryByRole('alert')).toBeNull();
    expect(within(reopened).getByLabelText('Data').getAttribute('aria-invalid')).toBeNull();
  });

  it('names the controls without reading the icon glyphs and marks the active environment', async () => {
    route({
      ...baseHandlers,
      'GET /api/mappings/environments': () =>
        json({
          environments: [
            { id: 'datascape', label: 'Datascape', description: 'Rolling terrain', available: true },
            { id: 'cosmic', label: 'Cosmic', description: 'Star field', available: false },
          ],
        }),
    });
    const mapping = { environment: 'datascape', points: [{ id: 1, label: 'A', note: 'C4' }], narrative: 'x' } as unknown as SynestheticMapping;
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    await screen.findByTestId('scene');

    for (const name of ['Play the data', 'Go live Pro only', 'Previous point', 'Next point', 'Export image', 'Record video Pro only']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    const envs = screen.getByRole('group', { name: 'Environments' });
    const datascape = within(envs).getByRole('button', { name: 'Datascape' });
    const cosmic = within(envs).getByRole('button', { name: 'Cosmic Pro only' });
    expect(datascape.getAttribute('aria-pressed')).toBe('true');
    expect(cosmic.getAttribute('aria-pressed')).toBe('false');
    // Locked environments stay in the tab order and explain themselves instead of being skipped.
    expect((cosmic as HTMLButtonElement).disabled).toBe(false);
    expect(cosmic.getAttribute('aria-disabled')).toBe('true');
    expect(datascape.getAttribute('aria-disabled')).toBeNull();
    const describedBy = (id: string) => document.getElementById(id)?.textContent;
    expect(describedBy(datascape.getAttribute('aria-describedby')!)).toBe('Rolling terrain');
    expect(describedBy(cosmic.getAttribute('aria-describedby')!)).toBe('Star field');
    fireEvent.click(cosmic);
    expect(useStudio.getState().activeEnvironment).toBe('datascape');
    expect(screen.getByText('Cosmic is available on Pro.')).toBeTruthy();
  });

  it('marks which dataset is selected and shows the delete button on touch screens', async () => {
    route({
      ...baseHandlers,
      'GET /api/datasets': () =>
        json({ datasets: [dataset, { ...dataset, id: 'd2', name: 'two.csv' }], uploadsRemaining: 4, tier: null }),
    });
    renderStudio();
    await screen.findByRole('button', { name: 'Delete two.csv' });
    const pick = (name: string) => screen.getByRole('button', { name: `${name} 3 rows` });
    act(() => useStudio.setState({ activeDatasetId: 'd1' }));
    expect(pick('sales.csv').getAttribute('aria-pressed')).toBe('true');
    expect(pick('two.csv').getAttribute('aria-pressed')).toBe('false');
    // Phones and tablets have no hover, so the delete button must not depend on it.
    expect(screen.getByRole('button', { name: 'Delete two.csv' }).className).toContain('[@media(hover:none)]:opacity-100');
  });

  it('invites users who skipped the quiz to take it, and lets others retune', async () => {
    route(baseHandlers);
    useAuth.setState({ hasProfile: false });
    renderStudio();
    const take = await screen.findByRole('link', { name: 'Take the quiz' });
    expect(take.getAttribute('href')).toBe('/onboarding');
    expect(screen.queryByRole('link', { name: 'Retune profile' })).toBeNull();
    cleanup();

    useAuth.setState({ hasProfile: true });
    renderStudio();
    expect(await screen.findByRole('link', { name: 'Retune profile' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Take the quiz' })).toBeNull();
  });

  describe('monthly upload limit', () => {
    const atLimit = { ...baseHandlers, 'GET /api/datasets': () => json({ datasets: [dataset], uploadsRemaining: 0, tier: null }) };
    const dropOne = () => ({
      dataTransfer: { files: [new File(['a,b\n1,2'], 'more.csv', { type: 'text/csv' })], types: ['Files'], dropEffect: 'none' },
    });

    it('explains the limit before a file is picked and disables upload and paste', async () => {
      route(atLimit);
      renderStudio();
      const notice = await screen.findByTestId('upload-limit');
      expect(notice.textContent).toMatch(/You have used all your uploads this month\. The count starts over on [A-Z][a-z]+ 1\./);
      expect(notice.textContent).toContain('Your existing datasets still work.');
      expect(notice.textContent).not.toMatch(/[\u2013\u2014]/);
      const uploadBtn = screen.getByRole('button', { name: 'Upload CSV · Excel · JSON · text' }) as HTMLButtonElement;
      expect(uploadBtn.disabled).toBe(true);
      expect(uploadBtn.getAttribute('aria-describedby')).toBe('upload-limit');
      expect((screen.getByRole('button', { name: 'Or paste data' }) as HTMLButtonElement).disabled).toBe(true);
      expect(within(notice).getByRole('button', { name: 'Upgrade to Pro for unlimited uploads' })).toBeTruthy();
    });

    it('does not send a dropped file once the limit is reached', async () => {
      route(atLimit);
      renderStudio();
      await screen.findByTestId('upload-limit');
      const zone = screen.getByTestId('data-drop-zone');
      fireEvent.drop(zone, dropOne());
      await waitFor(() => expect(screen.getByRole('status').textContent ?? '').toMatch(/used all your uploads/));
      expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/datasets' && i?.method === 'POST')).toBe(false);
    });

    it('starts checkout from the limit notice for free users', async () => {
      const checkout = vi.fn((init?: RequestInit) => json({ url: '/checkout-test', method: init?.method }));
      route({ ...atLimit, 'POST /api/billing/checkout': checkout });
      const hrefSet = vi.fn();
      vi.stubGlobal('location', { ...window.location, set href(v: string) { hrefSet(v); } });
      renderStudio();
      const notice = await screen.findByTestId('upload-limit');
      fireEvent.click(within(notice).getByRole('button', { name: 'Upgrade to Pro for unlimited uploads' }));
      await waitFor(() => expect(checkout).toHaveBeenCalledTimes(1));
      expect(JSON.parse(String(checkout.mock.calls[0]?.[0]?.body))).toEqual({ tier: 'pro' });
    });

    it('shows no limit notice while uploads remain or on unlimited plans', async () => {
      route({ ...baseHandlers, 'GET /api/datasets': () => json({ datasets: [dataset], uploadsRemaining: null, tier: null }) });
      renderStudio();
      await screen.findByRole('button', { name: 'Delete sales.csv' });
      expect(screen.queryByTestId('upload-limit')).toBeNull();
      expect((screen.getByRole('button', { name: 'Upload CSV · Excel · JSON · text' }) as HTMLButtonElement).disabled).toBe(false);
      expect(screen.getByTestId('data-drop-zone').textContent).toContain('or drop a file here');
    });
  });

  describe('live data connection', () => {
    type Handler = (...args: unknown[]) => void;
    function fakeSocket() {
      const handlers = new Map<string, Handler[]>();
      const sock = {
        active: true,
        emitted: [] as unknown[][],
        on(name: string, h: Handler) {
          handlers.set(name, [...(handlers.get(name) ?? []), h]);
          return sock;
        },
        emit(...args: unknown[]) {
          sock.emitted.push(args);
          return sock;
        },
        disconnect: vi.fn(),
        fire(name: string, ...args: unknown[]) {
          act(() => {
            for (const h of handlers.get(name) ?? []) h(...args);
          });
        },
      };
      return sock;
    }

    async function goLive() {
      route(baseHandlers);
      useAuth.setState({ user: { id: 'u1', email: 'a@example.com', name: 'A', tier: 'pro' } });
      const sock = fakeSocket();
      const { io } = await import('socket.io-client');
      vi.mocked(io).mockReset().mockReturnValue(sock as never);
      const mapping = { environment: 'datascape', points: [], narrative: 'A calm world.' } as unknown as SynestheticMapping;
      renderStudio();
      await screen.findByRole('button', { name: 'Delete sales.csv' });
      act(() => useStudio.setState({ mapping, activeDatasetId: 'd1' }));
      await screen.findByTestId('scene');
      fireEvent.click(screen.getByRole('button', { name: 'Go live' }));
      expect(io).toHaveBeenCalledTimes(1);
      return sock;
    }

    it('joins the stream on connect and again after an automatic reconnect', async () => {
      const sock = await goLive();
      expect(sock.emitted).toEqual([]);
      sock.fire('connect');
      expect(sock.emitted).toEqual([['stream:join', 'd1']]);

      sock.fire('disconnect', 'transport close');
      expect(screen.getByRole('status').textContent).toBe(
        'Live data lost its connection. It will resume when the connection returns.',
      );
      expect(screen.getByRole('button', { name: 'Live on' })).toBeTruthy();

      sock.fire('connect');
      expect(sock.emitted).toEqual([
        ['stream:join', 'd1'],
        ['stream:join', 'd1'],
      ]);
      expect(screen.getByRole('status').textContent).toBe('Live data reconnected.');
    });

    it('announces live on and off politely, shows the pressed state and keeps focus on the toggle', async () => {
      const sock = await goLive();
      const toggle = screen.getByRole('button', { name: 'Live on' });
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      toggle.focus();
      sock.fire('connect');
      const status = screen.getByRole('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toBe('Live data on.');
      expect(document.activeElement).toBe(toggle);

      fireEvent.click(toggle);
      expect(screen.getByRole('status').textContent).toBe('Live data off.');
      const off = screen.getByRole('button', { name: 'Go live' });
      expect(off.getAttribute('aria-pressed')).toBe('false');
      expect(document.activeElement).toBe(off);
      expect(sock.disconnect).toHaveBeenCalled();
    });

    it('shows long status messages in full instead of cutting them off', async () => {
      await goLive();
      expect(screen.getByRole('status').className).not.toMatch(/\btruncate\b/);
    });

    it('turns live off with a plain message when the first connection fails', async () => {
      const sock = await goLive();
      sock.fire('connect_error', new Error('xhr poll error'));
      expect(screen.getByRole('status').textContent).toBe(
        'Live data could not connect. Check your connection and try again.',
      );
      expect(screen.getByRole('button', { name: 'Go live' })).toBeTruthy();
    });

    it('asks the user to sign in again when the server refuses the connection', async () => {
      const sock = await goLive();
      sock.fire('connect');
      sock.active = false;
      sock.fire('connect_error', new Error('unauthorized'));
      expect(screen.getByRole('status').textContent).toBe('Your session has ended. Sign in again to use live data.');
      expect(screen.getByRole('button', { name: 'Go live' })).toBeTruthy();
    });

    it('turns live off when the server ends the stream', async () => {
      const sock = await goLive();
      sock.fire('connect');
      sock.fire('disconnect', 'io server disconnect');
      expect(screen.getByRole('status').textContent).toBe('Live data stopped. Press Go live to start it again.');
      expect(screen.getByRole('button', { name: 'Go live' })).toBeTruthy();
    });

    it('shows the server message and turns live off on a stream error', async () => {
      const sock = await goLive();
      sock.fire('connect');
      sock.fire('stream:error', { error: 'This dataset was deleted, so its live data stopped.' });
      expect(screen.getByRole('status').textContent).toBe('This dataset was deleted, so its live data stopped.');
      expect(screen.getByRole('button', { name: 'Go live' })).toBeTruthy();
      expect(sock.disconnect).toHaveBeenCalled();
    });
  });
});

// A still world for people who find the drift distracting, without changing system settings.
describe('Studio Calm scene', () => {
  const mapping = { environment: 'datascape', points: [], narrative: 'A calm world.' } as unknown as SynestheticMapping;

  function stubReducedMotion(reduce: boolean) {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === REDUCED_MOTION_QUERY ? reduce : false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  }

  afterEach(() => window.localStorage.clear());

  it('holds the world still and remembers the choice', async () => {
    stubReducedMotion(false);
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    const calm = screen.getByRole('button', { name: 'Calm scene' });
    expect(calm.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('scene').getAttribute('data-calm')).toBe('false');
    fireEvent.click(calm);
    expect(calm.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('scene').getAttribute('data-calm')).toBe('true');
    expect(window.localStorage.getItem(CALM_SCENE_KEY)).toBe('1');
    fireEvent.click(calm);
    expect(screen.getByTestId('scene').getAttribute('data-calm')).toBe('false');
    expect(window.localStorage.getItem(CALM_SCENE_KEY)).toBeNull();
  });

  it('starts calm for a viewer who chose it before', async () => {
    stubReducedMotion(false);
    window.localStorage.setItem(CALM_SCENE_KEY, '1');
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    expect(screen.getByRole('button', { name: 'Calm scene' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('scene').getAttribute('data-calm')).toBe('true');
  });

  it('is hidden when the system already asks for reduced motion', async () => {
    stubReducedMotion(true);
    route(baseHandlers);
    renderStudio();
    await screen.findByRole('button', { name: 'Delete sales.csv' });
    act(() => useStudio.setState({ mapping }));
    expect(screen.queryByRole('button', { name: 'Calm scene' })).toBeNull();
  });
});
