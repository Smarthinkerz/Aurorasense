// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import Account, { nextResetLabel, usageSentence } from '../pages/Account';
import { useAuth } from '../store';
import { tokenStore } from '../lib/api';
import { hardNavigate } from '../lib/navigation';

vi.mock('../lib/navigation', () => ({ hardNavigate: vi.fn() }));

// Every request is answered here; nothing leaves the process. The plan usage
// request made on load goes to usageMock so fetchMock only sees form actions.
const fetchMock = vi.fn();
const usageMock = vi.fn();

const PRO = {
  name: 'pro',
  label: 'Pro',
  monthlyPriceUsd: 49,
  uploadsPerMonth: null,
  environments: 'all',
  realtime: true,
  export4k: true,
  collaboration: false,
  apiAccess: false,
};
const FREE = { ...PRO, name: 'free', label: 'Free', monthlyPriceUsd: 0, uploadsPerMonth: 3, realtime: false, export4k: false };

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  fetchMock.mockReset();
  usageMock.mockReset();
  usageMock.mockImplementation(async () => json(200, { datasets: [], uploadsRemaining: null, tier: PRO }));
  vi.mocked(hardNavigate).mockReset();
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    url === '/api/datasets' ? usageMock(url, init) : fetchMock(url, init),
  );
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
    expect((await screen.findByText(/Your password was changed/)).getAttribute('role')).toBe('status');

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
    expect((await screen.findByText('Your data was downloaded.')).getAttribute('role')).toBe('status');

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

  it('shows unlimited uploads for a paid plan', async () => {
    renderAccount();
    expect(await screen.findByText('Your Pro plan includes unlimited uploads.')).toBeTruthy();
    expect(screen.queryByText(/Upgrade to Pro in the studio/)).toBeNull();
    const [, init] = usageMock.mock.calls[0];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer old-token');
  });

  it('shows how many free uploads are used and left, with a way to upgrade', async () => {
    usageMock.mockImplementation(async () => json(200, { datasets: [], uploadsRemaining: 1, tier: FREE }));
    renderAccount();
    expect(await screen.findByText(/You have used 2 of 3 uploads this month, 1 left\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Upgrade to Pro in the studio' }).getAttribute('href')).toBe('/studio');
    // Inside a sentence the link needs more than color to stand out (WCAG 1.4.1).
    expect(screen.getByRole('link', { name: 'Upgrade to Pro in the studio' }).className).toContain('underline');
  });

  it('says so when plan usage cannot be loaded, and the rest of the page still works', async () => {
    usageMock.mockImplementation(async () => json(500, { error: 'Server error.' }));
    renderAccount();
    expect(await screen.findByText('Your plan usage could not be loaded right now.')).toBeTruthy();
    expect(screen.getByLabelText('Current password')).toBeTruthy();
  });
});

describe('Account page accessibility', () => {
  it('describes the new password rule as lasting text, not only a placeholder', () => {
    renderAccount();
    const next = screen.getByLabelText('New password');
    expect(next.getAttribute('aria-describedby')).toBe('new-password-hint');
    expect(document.getElementById('new-password-hint')!.textContent).toBe('Use at least 8 characters.');
    expect(next.getAttribute('placeholder')).toBe('New password');
  });

  it('ties a mismatch to the confirm field and moves focus there', async () => {
    renderAccount();
    fill('password123', 'newpassword1', 'newpassword2');
    const alert = await screen.findByRole('alert');
    const confirm = screen.getByLabelText('Confirm new password');
    expect(confirm.getAttribute('aria-invalid')).toBe('true');
    expect(confirm.getAttribute('aria-describedby')).toBe(alert.id);
    expect(document.activeElement).toBe(confirm);
    expect(screen.getByLabelText('Current password').getAttribute('aria-invalid')).toBeNull();
  });

  it('ties a wrong current password to that field and moves focus there', async () => {
    fetchMock.mockResolvedValue(json(401, { error: 'Current password is incorrect.', code: 'WRONG_PASSWORD' }));
    renderAccount();
    fill('nope12345', 'newpassword1', 'newpassword1');
    const alert = await screen.findByRole('alert');
    const current = screen.getByLabelText('Current password');
    await vi.waitFor(() => expect(document.activeElement).toBe(current));
    expect(current.getAttribute('aria-invalid')).toBe('true');
    expect(current.getAttribute('aria-describedby')).toBe(alert.id);
  });

  it('ties a reused password to the new password field and keeps its hint', async () => {
    fetchMock.mockResolvedValue(json(400, { error: 'Choose a new password that differs from the current one.' }));
    renderAccount();
    fill('password123', 'password123', 'password123');
    await screen.findByRole('alert');
    const next = screen.getByLabelText('New password');
    await vi.waitFor(() => expect(document.activeElement).toBe(next));
    expect(next.getAttribute('aria-invalid')).toBe('true');
    expect(next.getAttribute('aria-describedby')).toBe('new-password-hint password-error');
  });

  it('moves focus into the delete form and back out when it is closed', async () => {
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const password = screen.getByLabelText('Password to confirm deletion');
    expect(document.activeElement).toBe(password);
    expect(password.getAttribute('aria-describedby')).toBe('delete-warning');
    fireEvent.click(screen.getByRole('button', { name: 'Keep my account' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete my account' }));
  });

  it('closes the delete form with Escape and puts focus back on Delete my account', () => {
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const password = screen.getByLabelText('Password to confirm deletion');
    fireEvent.change(password, { target: { value: 'typed' } });
    fireEvent.keyDown(password, { key: 'Escape' });
    expect(screen.queryByLabelText('Password to confirm deletion')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete my account' }));
    expect(fetchMock).not.toHaveBeenCalled();
    // Opening it again starts empty.
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect((screen.getByLabelText('Password to confirm deletion') as HTMLInputElement).value).toBe('');
  });

  it('keeps both success regions in the page before anything happens, so their text is announced', () => {
    renderAccount();
    const regions = screen.getAllByRole('status');
    expect(regions).toHaveLength(2);
    for (const region of regions) expect(region.textContent).toBe('');
  });

  it('puts keyboard focus back on Change password after a successful change', async () => {
    let answer: (r: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((r) => (answer = r)));
    renderAccount();
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'newpassword1' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'newpassword1' } });
    const button = screen.getByRole('button', { name: 'Change password' });
    button.focus();
    fireEvent.click(button);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    // A browser drops focus to the page body when the focused button becomes disabled.
    const elsewhere = document.body.appendChild(document.createElement('input'));
    elsewhere.focus();
    elsewhere.remove();
    expect(document.activeElement).not.toBe(button);
    answer(json(200, { ok: true, token: 'new-token' }));
    await screen.findByText(/Your password was changed/);
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change password' })));
  });

  it('puts keyboard focus back on Download my data after the file is ready', async () => {
    let answer: (r: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((r) => (answer = r)));
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    URL.createObjectURL = vi.fn(() => 'blob:export');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderAccount();
    const button = screen.getByRole('button', { name: 'Download my data' });
    button.focus();
    fireEvent.click(button);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    // A browser drops focus to the page body when the focused button becomes disabled.
    const elsewhere = document.body.appendChild(document.createElement('input'));
    elsewhere.focus();
    elsewhere.remove();
    expect(document.activeElement).not.toBe(button);
    answer(json(200, { format: 'aurorasense-export', exportedAt: '2026-12-06T13:00:00.000Z' }));
    await screen.findByText('Your data was downloaded.');
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Download my data' })));

    click.mockRestore();
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
  });

  it('marks a wrong delete password invalid, links the error and refocuses the field', async () => {
    fetchMock.mockResolvedValue(json(401, { error: 'Password is incorrect.', code: 'WRONG_PASSWORD' }));
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const password = screen.getByLabelText('Password to confirm deletion');
    fireEvent.change(password, { target: { value: 'wrong-one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete forever' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Password is incorrect.');
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-describedby')).toBe('delete-warning delete-error');
    expect(document.activeElement).toBe(password);
  });

  it('links a refused deletion without marking the password wrong', async () => {
    fetchMock.mockResolvedValue(
      json(409, {
        error: 'Your paid subscription is still active. Cancel it first, then delete your account.',
        code: 'SUBSCRIPTION_ACTIVE',
      }),
    );
    renderAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const password = screen.getByLabelText('Password to confirm deletion');
    fireEvent.change(password, { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete forever' }));
    await screen.findByRole('alert');
    expect(password.getAttribute('aria-invalid')).toBeNull();
    expect(password.getAttribute('aria-describedby')).toBe('delete-warning delete-error');
  });
});

describe('plan usage wording', () => {
  const now = new Date('2026-12-06T20:00:00Z');

  it('names the first of next month as the reset day, across the year end', () => {
    expect(nextResetLabel(now)).toBe('January 1');
    expect(nextResetLabel(new Date('2026-03-31T23:59:59Z'))).toBe('April 1');
  });

  it('counts used uploads from what is left and never goes below zero or above the limit', () => {
    const free = FREE as never;
    expect(usageSentence({ tier: free, uploadsRemaining: 3 }, now)).toBe(
      'You have used 0 of 3 uploads this month, 3 left. The count starts over on January 1.',
    );
    expect(usageSentence({ tier: free, uploadsRemaining: 0 }, now)).toBe(
      'You have used 3 of 3 uploads this month, 0 left. The count starts over on January 1.',
    );
    expect(usageSentence({ tier: free, uploadsRemaining: 9 }, now)).toMatch(/used 0 of 3/);
    expect(usageSentence({ tier: { ...FREE, uploadsPerMonth: 1 } as never, uploadsRemaining: 1 }, now)).toMatch(
      /used 0 of 1 upload this month/,
    );
  });
});
