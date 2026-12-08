// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import AuthPage from '../pages/AuthPage';
import { useAuth } from '../store';

// Every request is answered here; nothing leaves the process.
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/studio" element={<p>Studio page</p>} />
        <Route path="/onboarding" element={<p>Onboarding page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AuthPage accessibility', () => {
  it('labels every field so screen readers can name it', () => {
    renderAt('/auth?mode=register');
    expect(screen.getByLabelText('Name')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
  });

  it('marks the active mode button as pressed', () => {
    renderAt('/auth');
    const signIn = screen.getByRole('button', { name: 'Sign in', pressed: true });
    expect(signIn).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create account', pressed: false }));
    expect(screen.getByRole('button', { name: 'Create account', pressed: true })).toBeTruthy();
  });

  it('announces a failed sign in as an alert', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Invalid email or password.' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    );
    renderAt('/auth');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrongpass1' } });
    fireEvent.submit(screen.getByLabelText('Email').closest('form')!);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Invalid email or password.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/auth/login');
  });

  it('shows the rate limit message after too many failed sign ins', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ error: 'Too many failed sign in attempts for this email. Wait 15 minutes and try again.', code: 'RATE_LIMIT' }),
        { status: 429, headers: { 'content-type': 'application/json' } },
      ),
    );
    renderAt('/auth');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrongpass1' } });
    fireEvent.submit(screen.getByLabelText('Email').closest('form')!);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Wait 15 minutes and try again.');
    expect(alert.textContent).not.toContain('429');
  });

  it('goes to the studio after a successful sign in', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ token: 't', user: { id: 'u1', email: 'a@example.com', name: null, tier: 'free' } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    renderAt('/auth');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'rightpass1' } });
    fireEvent.submit(screen.getByLabelText('Email').closest('form')!);
    await waitFor(() => expect(screen.getByText('Studio page')).toBeTruthy());
  });

  it('records whether the account already took the quiz', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          token: 't',
          user: { id: 'u1', email: 'a@example.com', name: null, tier: 'free' },
          hasProfile: true,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    useAuth.setState({ hasProfile: false });
    renderAt('/auth');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'rightpass1' } });
    fireEvent.submit(screen.getByLabelText('Email').closest('form')!);
    await waitFor(() => expect(screen.getByText('Studio page')).toBeTruthy());
    expect(useAuth.getState().hasProfile).toBe(true);
  });
});

describe('AuthPage landmarks', () => {
  it('has one main landmark and a level one heading that follows the mode', () => {
    renderAt('/auth');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sign in to AuroraSense');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Create your AuroraSense account');
  });
});

describe('AuthPage connection errors', () => {
  it('shows a plain message when the server cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    renderAt('/auth');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'rightpass1' } });
    fireEvent.submit(screen.getByLabelText('Email').closest('form')!);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Could not reach AuroraSense. Check your connection and try again.');
    expect(alert.textContent).not.toContain('fetch');
    const submit = screen.getAllByRole('button', { name: 'Sign in' }).find((b) => b.getAttribute('type') === 'submit');
    expect((submit as HTMLButtonElement).disabled).toBe(false);
  });

  it('limits the name field to the length the server accepts', () => {
    renderAt('/auth?mode=register');
    expect(screen.getByLabelText('Name').getAttribute('maxlength')).toBe('80');
  });
});
