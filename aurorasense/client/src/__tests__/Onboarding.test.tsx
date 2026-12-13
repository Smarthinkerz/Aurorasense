// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

vi.mock('../three/SceneRoot', () => ({ HeroAurora: () => null }));

import Onboarding from '../pages/Onboarding';
import Landing from '../pages/Landing';

const fetchMock = vi.fn();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderOnboarding() {
  return render(
    <MemoryRouter initialEntries={['/onboarding']}>
      <Routes>
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/studio" element={<p>Studio page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Answers the current question with its first option. */
function answerFirst() {
  const options = screen.getAllByRole('button').filter((b) => !/Back|Skip/.test(b.textContent ?? ''));
  fireEvent.click(options[0]);
}

describe('Onboarding accessibility', () => {
  it('exposes progress as a progressbar with values', () => {
    renderOnboarding();
    const bar = screen.getByRole('progressbar', { name: 'Profile progress' });
    expect(bar.getAttribute('aria-valuenow')).toBe('1');
    expect(bar.getAttribute('aria-valuemax')).toBe('15');
    answerFirst();
    expect(bar.getAttribute('aria-valuenow')).toBe('2');
  });

  it('moves focus to the next question after an answer', () => {
    renderOnboarding();
    answerFirst();
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Background music while you work?');
    expect(document.activeElement).toBe(heading);
  });

  it('saves all 15 answers and opens the studio', async () => {
    fetchMock.mockResolvedValue(json({ profile: {} }));
    renderOnboarding();
    for (let i = 0; i < 15; i++) answerFirst();
    await waitFor(() => expect(screen.getByText('Studio page')).toBeTruthy());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/profile');
    expect(JSON.parse(init.body)).toEqual({ answers: Array(15).fill(0) });
  });

  it('announces a failed save as an alert', async () => {
    fetchMock.mockResolvedValue(json({ error: 'Could not save your profile.' }, 500));
    renderOnboarding();
    for (let i = 0; i < 15; i++) answerFirst();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Could not save your profile.');
  });

  it('puts focus back on the chosen answer when the save fails', async () => {
    fetchMock.mockResolvedValue(json({ error: 'Could not save your profile.' }, 500));
    renderOnboarding();
    for (let i = 0; i < 14; i++) answerFirst();
    const options = screen.getAllByRole('button').filter((b) => !/Back|Skip/.test(b.textContent ?? ''));
    options[2].focus();
    fireEvent.click(options[2]);
    // Browsers drop focus from a button once it is disabled; the test DOM does not, so do it here.
    expect((options[2] as HTMLButtonElement).disabled).toBe(true);
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute('tabindex');
    expect(document.activeElement).toBe(document.body);
    await screen.findByRole('alert');
    await waitFor(() => expect(document.activeElement).toBe(options[2]));
    expect((options[2] as HTMLButtonElement).disabled).toBe(false);
    expect(options[2].getAttribute('aria-pressed')).toBe('true');
  });

  it('has a main landmark', () => {
    renderOnboarding();
    expect(screen.getByRole('main')).toBeTruthy();
  });

  it('shows the earlier answer as pressed after going back', () => {
    renderOnboarding();
    const firstOptions = () => screen.getAllByRole('button').filter((b) => !/Back|Skip/.test(b.textContent ?? ''));
    expect(firstOptions().every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    fireEvent.click(firstOptions()[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const options = firstOptions();
    expect(options[1].getAttribute('aria-pressed')).toBe('true');
    expect(options[0].getAttribute('aria-pressed')).toBe('false');
  });
});

describe('Onboarding keyboard', () => {
  const options = () => screen.getAllByRole('button').filter((b) => !/Back|Skip/.test(b.textContent ?? ''));

  it('groups the answers under the question', () => {
    renderOnboarding();
    const group = screen.getByRole('group', { name: 'When you remember a place, what comes back first?' });
    expect(group.querySelectorAll('button')).toHaveLength(4);
  });

  it('moves between answers with the arrow keys, Home and End, wrapping at the ends', () => {
    renderOnboarding();
    const group = screen.getByRole('group');
    options()[0].focus();
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options()[1]);
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(options()[2]);
    fireEvent.keyDown(group, { key: 'End' });
    expect(document.activeElement).toBe(options()[3]);
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options()[0]);
    fireEvent.keyDown(group, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options()[3]);
    fireEvent.keyDown(group, { key: 'Home' });
    expect(document.activeElement).toBe(options()[0]);
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(options()[3]);
  });

  it('ignores other keys and does not choose an answer while moving', () => {
    renderOnboarding();
    const group = screen.getByRole('group');
    options()[1].focus();
    fireEvent.keyDown(group, { key: 'a' });
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('When you remember a place, what comes back first?');
    expect(options().every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('states progress as text on the bar and on the focused question', () => {
    renderOnboarding();
    const bar = screen.getByRole('progressbar', { name: 'Profile progress' });
    expect(bar.getAttribute('aria-valuetext')).toBe('Question 1 of 15');
    answerFirst();
    expect(bar.getAttribute('aria-valuetext')).toBe('Question 2 of 15');
    const heading = screen.getByRole('heading', { level: 1 });
    const describedBy = (heading.getAttribute('aria-describedby') ?? '').split(' ');
    const description = describedBy.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    expect(description).toContain('Question 2 of 15');
    expect(description).toContain('arrow keys');
  });
});

describe('Landing accessibility', () => {
  it('does not skip heading levels', async () => {
    fetchMock.mockResolvedValue(json({ tiers: [] }));
    render(
      <MemoryRouter>
        <Landing />
      </MemoryRouter>,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const levels = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((h) => Number(h.tagName[1]));
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
  });
});
