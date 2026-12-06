// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import Account from '../pages/Account';
import { useAuth } from '../store';
import { tokenStore } from '../lib/api';

// Every request is answered here; nothing leaves the process.
const fetchMock = vi.fn();

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  tokenStore.set('old-token');
  useAuth.setState({ user: { id: 'u1', email: 'me@example.com', name: 'Me', tier: 'pro' } as never, ready: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  tokenStore.clear();
});

function renderAccount() {
  return render(
    <MemoryRouter initialEntries={['/account']}>
      <Routes>
        <Route path="/account" element={<Account />} />
        <Route path="/studio" element={<p>Studio page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fill(current: string, next: string, confirm: string) {
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: current } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: confirm } });
  fireEvent.submit(screen.getByLabelText('Current password').closest('form')!);
}

describe('Account page', () => {
  it('shows who is signed in and labels every field', () => {
    renderAccount();
    expect(screen.getByText('Signed in as me@example.com on the pro plan.')).toBeTruthy();
    expect(screen.getByLabelText('Current password')).toBeTruthy();
    expect(screen.getByLabelText('New password')).toBeTruthy();
    expect(screen.getByLabelText('Confirm new password')).toBeTruthy();
  });

  it('stops before calling the server when the new passwords differ', async () => {
    renderAccount();
    fill('password123', 'newpassword1', 'newpassword2');
    expect((await screen.findByRole('alert')).textContent).toBe('The new passwords do not match.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('changes the password, stores the fresh token and clears the form', async () => {
    fetchMock.mockResolvedValue(json(200, { ok: true, token: 'new-token' }));
    renderAccount();
    fill('password123', 'newpassword1', 'newpassword1');
    expect((await screen.findByRole('status')).textContent).toMatch(/Your password was changed/);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/password');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ currentPassword: 'password123', newPassword: 'newpassword1' });
    expect(init.headers.Authorization).toBe('Bearer old-token');
    expect(tokenStore.get()).toBe('new-token');
    expect((screen.getByLabelText('Current password') as HTMLInputElement).value).toBe('');
  });

  it('announces a wrong current password', async () => {
    fetchMock.mockResolvedValue(json(401, { error: 'Current password is incorrect.', code: 'WRONG_PASSWORD' }));
    renderAccount();
    fill('nope12345', 'newpassword1', 'newpassword1');
    expect((await screen.findByRole('alert')).textContent).toBe('Current password is incorrect.');
    expect(tokenStore.get()).toBe('old-token');
  });

  it('links back to the studio', () => {
    renderAccount();
    fireEvent.click(screen.getByRole('link', { name: 'Back to the studio' }));
    expect(screen.getByText('Studio page')).toBeTruthy();
  });
});
