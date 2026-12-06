// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import Account from '../pages/Account';
import { useAuth } from '../store';
import { tokenStore } from '../lib/api';
import { hardNavigate } from '../lib/navigation';

vi.mock('../lib/navigation', () => ({ hardNavigate: vi.fn() }));

// Every request is answered here; nothing leaves the process.
const fetchMock = vi.fn();

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(hardNavigate).mockReset();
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

  it('deletes the account after the password is confirmed and signs out', async () => {
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.change(screen.getByLabelText('Password to confirm deletion'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete forever' }));
    await vi.waitFor(() => expect(hardNavigate).toHaveBeenCalledWith('/'));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/account');
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(init.body)).toEqual({ password: 'password123' });
    expect(init.headers.Authorization).toBe('Bearer old-token');
    expect(tokenStore.get()).toBeNull();
  });

  it('keeps the user signed in and explains when deletion is refused', async () => {
    fetchMock.mockResolvedValue(
      json(409, {
        error: 'Your paid subscription is still active. Cancel it first, then delete your account.',
        code: 'SUBSCRIPTION_ACTIVE',
      }),
    );
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.change(screen.getByLabelText('Password to confirm deletion'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete forever' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/subscription is still active/);
    expect(tokenStore.get()).toBe('old-token');
    expect(useAuth.getState().user).not.toBeNull();
  });

  it('can back out of deletion without calling the server', () => {
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep my account' }));
    expect(screen.queryByLabelText('Password to confirm deletion')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('downloads the account data as a JSON file', async () => {
    fetchMock.mockResolvedValue(json(200, { format: 'aurorasense-export', exportedAt: '2026-12-06T13:00:00.000Z' }));
    const createUrl = vi.fn(() => 'blob:export');
    const revokeUrl = vi.fn();
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;
    const clicked: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });

    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Download my data' }));
    expect((await screen.findByRole('status')).textContent).toBe('Your data was downloaded.');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/export');
    expect(init.headers.Authorization).toBe('Bearer old-token');
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual(['aurorasense-export-2026-12-06.json']);
    click.mockRestore();
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
  });

  it('explains when the download fails', async () => {
    fetchMock.mockResolvedValue(json(401, { error: 'Session expired. Sign in again.' }));
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Download my data' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Session expired. Sign in again.');
    expect(screen.getByRole('button', { name: 'Download my data' })).toBeTruthy();
  });
});
