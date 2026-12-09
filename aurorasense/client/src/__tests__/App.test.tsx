// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

// Heavy pages and the 3D hero are swapped for markers so the router logic is
// tested on its own. Every request is answered by fetchMock; nothing leaves the process.
vi.mock('../pages/Studio', () => ({ default: () => <p>Studio page</p> }));
vi.mock('../pages/Onboarding', () => ({ default: () => <p>Onboarding page</p> }));
vi.mock('../three/SceneRoot', () => ({ HeroAurora: () => null }));

import App from '../App';
import { useAuth } from '../store';

const fetchMock = vi.fn();
const user = { id: 'u1', email: 'a@example.com', name: null, tier: 'free' };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function answer(me: () => Response) {
  fetchMock.mockImplementation((url: string) => {
    if (url === '/api/auth/me') return Promise.resolve(me());
    if (url === '/api/billing/tiers') return Promise.resolve(json({ tiers: [] }));
    return Promise.reject(new Error(`unexpected request ${url}`));
  });
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
  useAuth.setState({ user: null, hasProfile: false, ready: false });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App routing guards', () => {
  it('sends a visitor with no session from /studio to the sign in page', async () => {
    answer(() => json({}, 500));
    renderAt('/studio');
    await waitFor(() => expect(document.querySelector('input[type="password"]')).toBeTruthy());
    expect(screen.queryByText('Studio page')).toBeNull();
    // No token means no session lookup at all.
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/me', expect.anything());
  });

  it('sends a visitor with no session from /onboarding to the sign in page', async () => {
    answer(() => json({}, 500));
    renderAt('/onboarding');
    await waitFor(() => expect(document.querySelector('input[type="password"]')).toBeTruthy());
    expect(screen.queryByText('Onboarding page')).toBeNull();
  });

  it('opens the studio for a signed in user once the session loads', async () => {
    localStorage.setItem('aurorasense.token', 'tok');
    answer(() => json({ user, profile: { id: 'p1' } }));
    renderAt('/studio');
    expect(await screen.findByText('Studio page')).toBeTruthy();
    expect(useAuth.getState().hasProfile).toBe(true);
  });

  it('opens onboarding for a signed in user', async () => {
    localStorage.setItem('aurorasense.token', 'tok');
    answer(() => json({ user, profile: null }));
    renderAt('/onboarding');
    expect(await screen.findByText('Onboarding page')).toBeTruthy();
  });

  it('shows a loading message while the session is checked', () => {
    localStorage.setItem('aurorasense.token', 'tok');
    fetchMock.mockImplementation(() => new Promise(() => {}));
    renderAt('/studio');
    expect(screen.getByText('Loading your session…')).toBeTruthy();
  });

  it('clears a rejected token and falls back to sign in', async () => {
    localStorage.setItem('aurorasense.token', 'expired');
    answer(() => json({ error: 'Unauthorized' }, 401));
    renderAt('/studio');
    await waitFor(() => expect(document.querySelector('input[type="password"]')).toBeTruthy());
    expect(localStorage.getItem('aurorasense.token')).toBeNull();
  });

  it('sends unknown paths to the landing page', async () => {
    answer(() => json({}, 500));
    renderAt('/no-such-page');
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start free' })).toBeTruthy();
  });
});

describe('Skip to main content link', () => {
  it('is the first focusable element on the landing page', async () => {
    answer(() => json({}, 500));
    renderAt('/');
    await screen.findByRole('main');
    const focusable = document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
    expect(focusable[0]).toBe(screen.getByRole('link', { name: 'Skip to main content' }));
  });

  it('moves keyboard focus to the main region without changing the address', async () => {
    answer(() => json({}, 500));
    renderAt('/auth');
    const main = await screen.findByRole('main');
    screen.getByRole('link', { name: 'Skip to main content' }).click();
    expect(document.activeElement).toBe(main);
    expect(main.getAttribute('tabindex')).toBe('-1');
  });

  it('stays visually hidden until it is focused', async () => {
    answer(() => json({}, 500));
    renderAt('/');
    const link = await screen.findByRole('link', { name: 'Skip to main content' });
    expect(link.className).toContain('sr-only');
    expect(link.className).toContain('focus:not-sr-only');
  });
});

describe('Skip link target', () => {
  it.each(['Landing', 'AuthPage', 'Account', 'Onboarding', 'Studio'])('%s gives its main region the #main id', async (page) => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    // Vitest runs from the client folder.
    const source = fs.readFileSync(path.resolve('src/pages', `${page}.tsx`), 'utf8');
    expect(source).toMatch(/<main id="main"/);
  });
});
