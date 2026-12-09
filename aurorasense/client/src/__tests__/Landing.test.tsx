// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { TierSpec } from '../types';

// The 3D hero needs WebGL; it is replaced here. Requests are answered by fetchMock.
vi.mock('../three/SceneRoot', () => ({
  HeroAurora: ({ paused }: { paused?: boolean }) => <div data-testid="hero" data-paused={String(Boolean(paused))} />,
}));

import Landing from '../pages/Landing';
import { useAuth } from '../store';
import { HERO_PAUSED_KEY, REDUCED_MOTION_QUERY } from '../lib/motion';

const fetchMock = vi.fn();

const tiers: TierSpec[] = [
  { name: 'free', label: 'Free', monthlyPriceUsd: 0, uploadsPerMonth: 3, environments: ['datascape', 'cosmic'], realtime: false, export4k: false, collaboration: false, apiAccess: false },
  { name: 'pro', label: 'Pro', monthlyPriceUsd: 29, uploadsPerMonth: null, environments: 'all', realtime: true, export4k: true, collaboration: false, apiAccess: false },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function renderLanding() {
  return render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useAuth.setState({ user: null, hasProfile: false, ready: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === REDUCED_MOTION_QUERY ? reduce : false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

// WCAG 2.2.2: the hero ribbon animates on its own next to text, so it needs a way to stop.
describe('Landing hero animation', () => {
  it('pauses and plays the ribbon and remembers the choice', async () => {
    fetchMock.mockResolvedValue(json({ tiers }));
    stubReducedMotion(false);
    renderLanding();
    const hero = await screen.findByTestId('hero');
    expect(hero.getAttribute('data-paused')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Pause animation' }));
    expect(screen.getByTestId('hero').getAttribute('data-paused')).toBe('true');
    expect(window.localStorage.getItem(HERO_PAUSED_KEY)).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Play animation' }));
    expect(screen.getByTestId('hero').getAttribute('data-paused')).toBe('false');
    expect(window.localStorage.getItem(HERO_PAUSED_KEY)).toBeNull();
  });

  it('starts paused for a visitor who paused it before', async () => {
    fetchMock.mockResolvedValue(json({ tiers }));
    stubReducedMotion(false);
    window.localStorage.setItem(HERO_PAUSED_KEY, '1');
    renderLanding();
    expect((await screen.findByTestId('hero')).getAttribute('data-paused')).toBe('true');
    expect(screen.getByRole('button', { name: 'Play animation' })).toBeTruthy();
  });

  it('still works when storage is blocked', async () => {
    fetchMock.mockResolvedValue(json({ tiers }));
    stubReducedMotion(false);
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderLanding();
    await screen.findByTestId('hero');
    fireEvent.click(screen.getByRole('button', { name: 'Pause animation' }));
    expect(screen.getByTestId('hero').getAttribute('data-paused')).toBe('true');
    get.mockRestore();
    set.mockRestore();
  });

  it('hides the button when the system already holds the ribbon still', async () => {
    fetchMock.mockResolvedValue(json({ tiers }));
    stubReducedMotion(true);
    renderLanding();
    await screen.findByTestId('hero');
    expect(screen.queryByRole('button', { name: /animation/ })).toBeNull();
  });
});

describe('Landing', () => {
  it('builds the pricing cards from the tier spec the server returns', async () => {
    fetchMock.mockResolvedValue(json({ tiers }));
    renderLanding();
    await screen.findByRole('heading', { name: 'Free' });
    const free = screen.getByRole('listitem', { name: 'Free' });
    const pro = screen.getByRole('listitem', { name: 'Pro' });
    expect(within(free).getByText('3 uploads a month')).toBeTruthy();
    expect(within(free).getByText('2 environments')).toBeTruthy();
    expect(within(free).getByText('Static datasets')).toBeTruthy();
    expect(within(pro).getByText('Unlimited uploads')).toBeTruthy();
    expect(within(pro).getByText('All five environments')).toBeTruthy();
    expect(within(pro).getByRole('link', { name: 'Get Pro' }).getAttribute('href')).toBe('/auth?mode=register');
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/billing/tiers');
  });

  it('still renders the page when the tier request fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    renderLanding();
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Pricing' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Free' })).toBeNull();
    expect((await screen.findByRole('status')).textContent).toBe(
      'Plans could not be loaded right now. Refresh the page to try again.',
    );
  });

  it('says the plans are loading, then lists them for screen readers with the price read per month', async () => {
    let answer: (r: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    renderLanding();
    expect(screen.getByRole('status').textContent).toBe('Loading plans…');
    answer(json({ tiers }));
    const plans = await screen.findByRole('list', { name: 'Plans' });
    expect(screen.queryByRole('status')).toBeNull();
    expect(within(plans).getAllByRole('listitem', { name: /Free|Pro/ })).toHaveLength(2);
    const pro = screen.getByRole('listitem', { name: 'Pro' });
    // "/mo" is hidden from screen readers; they hear "per month" instead.
    expect(within(pro).getByText('/mo').getAttribute('aria-hidden')).toBe('true');
    expect(within(pro).getByText('per month').className).toContain('sr-only');
    const includes = within(pro).getByRole('list', { name: 'What Pro includes' });
    expect(within(includes).getByText('Live mode with a simulated real-time feed')).toBeTruthy();
    // Each plan's action is a real link reachable with the keyboard.
    expect(within(pro).getByRole('link', { name: 'Get Pro' }).tagName).toBe('A');
    expect(within(screen.getByRole('listitem', { name: 'Free' })).getByRole('link', { name: 'Start free' })).toBeTruthy();
  });

  it('treats an empty plan list as not loaded instead of showing an empty section', async () => {
    fetchMock.mockResolvedValue(json({ tiers: [] }));
    renderLanding();
    expect((await screen.findByText(/Plans could not be loaded right now/)).getAttribute('role')).toBe('status');
  });

  it('keeps the page content inside one main landmark with a labeled pricing region', () => {
    fetchMock.mockResolvedValue(json({ tiers: [] }));
    renderLanding();
    const main = screen.getByRole('main');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(main.contains(screen.getByRole('heading', { level: 1 }))).toBe(true);
    expect(screen.getByRole('region', { name: 'Pricing' })).toBeTruthy();
    expect(main.contains(screen.getByRole('contentinfo'))).toBe(false);
  });

  it('offers sign in and sign up to visitors', () => {
    fetchMock.mockResolvedValue(json({ tiers: [] }));
    renderLanding();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth');
    expect(screen.getByRole('link', { name: 'Start free' }).getAttribute('href')).toBe('/auth?mode=register');
    expect(screen.getByRole('link', { name: 'Turn a file into a world' }).getAttribute('href')).toBe('/auth?mode=register');
  });

  it('points signed in users straight to the studio', () => {
    fetchMock.mockResolvedValue(json({ tiers: [] }));
    useAuth.setState({ user: { id: 'u1', email: 'a@example.com', name: null, tier: 'free' } as never });
    renderLanding();
    expect(screen.getByRole('link', { name: 'Open Studio' }).getAttribute('href')).toBe('/studio');
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Turn a file into a world' }).getAttribute('href')).toBe('/studio');
  });

  it('keeps the header on one line on phones', () => {
    fetchMock.mockResolvedValue(json({ tiers: [] }));
    renderLanding();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    // Header buttons never wrap and use tighter padding below the sm breakpoint.
    for (const name of ['Sign in', 'Start free']) {
      const cls = within(nav).getByRole('link', { name }).className;
      expect(cls).toContain('whitespace-nowrap');
      expect(cls).toContain('!px-3 ');
      expect(cls).toContain('min-[360px]:!px-3.5');
      expect(cls).toContain('sm:!px-5');
    }
    // The in page Pricing link is dropped on phones; the section is reached by scrolling.
    expect(within(nav).getByRole('link', { name: 'Pricing' }).className).toMatch(/\bhidden\b.*\bsm:inline\b/);
    // Below 360px (for example a 320px phone) the header tightens its gutter, gaps and wordmark so it fits without sideways scrolling.
    const header = nav.closest('header')!;
    expect(header.className).toMatch(/\bpx-3\b.*\bmin-\[360px\]:px-4\b.*\bsm:px-6\b/);
    expect(header.className).toMatch(/\bgap-2\b.*\bmin-\[360px\]:gap-3\b/);
    expect(nav.className).toMatch(/\bgap-1\.5\b.*\bmin-\[360px\]:gap-2\b/);
    expect(header.querySelector('.font-display')!.className).toMatch(/\btext-sm\b.*\bmin-\[360px\]:text-base\b/);
    // The footer keeps a side gutter.
    expect(screen.getByRole('contentinfo').className).toContain('px-4');
  });
});
