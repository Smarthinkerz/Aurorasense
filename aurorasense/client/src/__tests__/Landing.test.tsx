// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { TierSpec } from '../types';

// The 3D hero needs WebGL; it is replaced here. Requests are answered by fetchMock.
vi.mock('../three/SceneRoot', () => ({ HeroAurora: () => null }));

import Landing from '../pages/Landing';
import { useAuth } from '../store';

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
});

describe('Landing', () => {
  it('builds the pricing cards from the tier spec the server returns', async () => {
    fetchMock.mockResolvedValue(json({ tiers }));
    renderLanding();
    const free = (await screen.findByRole('heading', { name: 'Free' })).closest('div.card') as HTMLElement;
    const pro = screen.getByRole('heading', { name: 'Pro' }).closest('div.card') as HTMLElement;
    expect(within(free).getByText('3 uploads / month')).toBeTruthy();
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
