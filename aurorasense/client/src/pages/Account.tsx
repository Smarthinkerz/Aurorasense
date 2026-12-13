import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError, tokenStore } from '../lib/api';
import { useAuth } from '../store';
import { hardNavigate } from '../lib/navigation';
import { nextResetLabel } from '../lib/format';
import type { TierSpec } from '../types';

interface PlanUsage {
  tier: TierSpec;
  uploadsRemaining: number | null;
}

export { nextResetLabel };

type PasswordField = 'current' | 'new' | 'confirm';

/** Which field of the password form a failed change points at. */
export function passwordErrorField(err: unknown): PasswordField {
  if (err instanceof ApiError && err.status === 400 && /differs from the current/i.test(err.message)) return 'new';
  return 'current';
}

/** One plain sentence about this month's uploads for the plan. */
export function usageSentence({ tier, uploadsRemaining }: PlanUsage, now: Date = new Date()): string {
  if (tier.uploadsPerMonth === null || uploadsRemaining === null) {
    return `Your ${tier.label} plan includes unlimited uploads.`;
  }
  const limit = tier.uploadsPerMonth;
  const left = Math.max(0, Math.min(limit, uploadsRemaining));
  const used = limit - left;
  const uploads = limit === 1 ? 'upload' : 'uploads';
  return `You have used ${used} of ${limit} ${uploads} this month, ${left} left. The count starts over on ${nextResetLabel(now)}.`;
}

export default function Account() {
  const user = useAuth((s) => s.user);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<PasswordField | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  // Change password is disabled while saving, which drops keyboard focus to the page.
  // After a successful change, put focus back on it if nothing else took focus.
  const refocusSubmit = useRef(false);

  useEffect(() => {
    if (busy || !refocusSubmit.current) return;
    refocusSubmit.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) submitRef.current?.focus();
  }, [busy]);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePasswordWrong, setDeletePasswordWrong] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const currentRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const deletePasswordRef = useRef<HTMLInputElement>(null);
  const deleteStartRef = useRef<HTMLButtonElement>(null);
  // Move focus after the delete form opens or closes, once the element exists.
  const focusAfterToggle = useRef<'form' | 'start' | null>(null);

  useEffect(() => {
    if (focusAfterToggle.current === 'form') deletePasswordRef.current?.focus();
    if (focusAfterToggle.current === 'start') deleteStartRef.current?.focus();
    focusAfterToggle.current = null;
  }, [confirmingDelete]);

  function keepAccount() {
    setConfirmingDelete(false);
    setDeletePassword('');
    setDeleteError(null);
    setDeletePasswordWrong(false);
    focusAfterToggle.current = 'start';
  }

  function fieldRef(field: PasswordField) {
    return field === 'new' ? newRef : field === 'confirm' ? confirmRef : currentRef;
  }

  const [usage, setUsage] = useState<PlanUsage | null>(null);
  const [usageError, setUsageError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/datasets')
      .then((res) => {
        if (!cancelled && res?.tier) setUsage({ tier: res.tier, uploadsRemaining: res.uploadsRemaining ?? null });
      })
      .catch(() => {
        if (!cancelled) setUsageError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exported, setExported] = useState(false);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  // The button is disabled while the file is prepared, which drops keyboard focus to the page.
  // Remember that it had focus, and put focus back once it is enabled again.
  const refocusExport = useRef(false);

  useEffect(() => {
    if (exporting || !refocusExport.current) return;
    refocusExport.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) exportButtonRef.current?.focus();
  }, [exporting]);

  async function downloadData() {
    setExportError(null);
    setExported(false);
    refocusExport.current = document.activeElement === exportButtonRef.current;
    setExporting(true);
    try {
      const data = await api.get('/auth/export');
      const day = typeof data?.exportedAt === 'string' ? data.exportedAt.slice(0, 10) : 'data';
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `aurorasense-export-${day}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExported(true);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setExporting(false);
    }
  }

  async function deleteAccount(e: FormEvent) {
    e.preventDefault();
    setDeleteError(null);
    setDeletePasswordWrong(false);
    setDeleting(true);
    try {
      await api.del('/auth/account', { password: deletePassword });
      // A full reload to the home page drops the session and any datasets
      // still held in memory, and skips the sign in redirect of the guard.
      tokenStore.clear();
      hardNavigate('/');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Something went wrong.');
      setDeletePasswordWrong(err instanceof ApiError && (err.code === 'WRONG_PASSWORD' || err.status === 400));
      setDeleting(false);
      // The disabled button drops focus; put it back on the password field.
      deletePasswordRef.current?.focus();
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setErrorField(null);
    setSaved(false);
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      setErrorField('confirm');
      confirmRef.current?.focus();
      return;
    }
    refocusSubmit.current = document.activeElement === submitRef.current;
    setBusy(true);
    try {
      const res = await api.post('/auth/password', { currentPassword, newPassword });
      if (typeof res?.token === 'string') tokenStore.set(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSaved(true);
    } catch (err) {
      refocusSubmit.current = false;
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      const field = passwordErrorField(err);
      setErrorField(field);
      // The submit button is disabled while busy, which drops focus. Put it on the field to fix.
      fieldRef(field).current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main" className="grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-sm">
        <Link to="/studio" className="font-display mb-8 block text-center text-lg">
          aurora<span className="aurora-text">sense</span>
        </Link>
        <div className="card p-6">
          <h1 className="font-display mb-1 text-lg">Account</h1>
          {user && (
            <p className="mb-6 text-sm text-dim">
              Signed in as {user.email} on the {user.tier} plan.
            </p>
          )}
          <h2 className="mb-3 text-sm uppercase tracking-wider text-dim">Plan</h2>
          <div className="mb-8 text-sm" aria-live="polite">
            {usage ? (
              <>
                <p>{usageSentence(usage)}</p>
                {usage.uploadsRemaining !== null && (
                  <p className="mt-2 text-dim">
                    Want more?{' '}
                    <Link to="/studio" className="text-aurora underline underline-offset-2 hover:text-ink">
                      Upgrade to Pro in the studio
                    </Link>{' '}
                    for unlimited uploads.
                  </p>
                )}
              </>
            ) : usageError ? (
              <p className="text-dim">Your plan usage could not be loaded right now.</p>
            ) : (
              <p className="text-dim">Loading your plan usage…</p>
            )}
          </div>
          <h2 className="mb-3 text-sm uppercase tracking-wider text-dim">Change password</h2>
          <form onSubmit={submit} className="space-y-3">
            <label htmlFor="current-password" className="sr-only">
              Current password
            </label>
            <input
              id="current-password"
              ref={currentRef}
              className="field"
              aria-invalid={errorField === 'current' ? true : undefined}
              aria-describedby={errorField === 'current' ? 'password-error' : undefined}
              type="password"
              required
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
            />
            <label htmlFor="new-password" className="sr-only">
              New password
            </label>
            <input
              id="new-password"
              ref={newRef}
              className="field"
              aria-invalid={errorField === 'new' ? true : undefined}
              aria-describedby={errorField === 'new' ? 'new-password-hint password-error' : 'new-password-hint'}
              type="password"
              required
              minLength={8}
              maxLength={200}
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
            />
            <p id="new-password-hint" className="text-xs text-dim">
              Use at least 8 characters.
            </p>
            <label htmlFor="confirm-password" className="sr-only">
              Confirm new password
            </label>
            <input
              id="confirm-password"
              ref={confirmRef}
              className="field"
              aria-invalid={errorField === 'confirm' ? true : undefined}
              aria-describedby={errorField === 'confirm' ? 'password-error' : undefined}
              type="password"
              required
              minLength={8}
              maxLength={200}
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
            {error && (
              <p id="password-error" className="text-sm text-magenta" role="alert">
                {error}
              </p>
            )}
            {/* Always rendered so screen readers announce the text when it appears. */}
            <p className={saved ? 'text-sm text-aurora' : 'sr-only'} role="status">
              {saved ? 'Your password was changed. Use the new one next time you sign in.' : ''}
            </p>
            <button ref={submitRef} type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'One moment…' : 'Change password'}
            </button>
          </form>
          <h2 className="mb-3 mt-8 text-sm uppercase tracking-wider text-dim">Your data</h2>
          <p className="mb-3 text-sm text-dim">
            Download a copy of your account details, datasets, mappings and cognitive profile as a JSON file.
          </p>
          <button ref={exportButtonRef} type="button" className="btn-ghost w-full" onClick={downloadData} disabled={exporting}>
            {exporting ? 'Preparing your file…' : 'Download my data'}
          </button>
          {exportError && (
            <p className="mt-3 text-sm text-magenta" role="alert">
              {exportError}
            </p>
          )}
          {/* Always rendered so screen readers announce the text when it appears. */}
          <p className={exported ? 'mt-3 text-sm text-aurora' : 'sr-only'} role="status">
            {exported ? 'Your data was downloaded.' : ''}
          </p>
          <h2 className="mb-3 mt-8 text-sm uppercase tracking-wider text-dim">Delete account</h2>
          {!confirmingDelete ? (
            <button
              ref={deleteStartRef}
              type="button"
              className="btn-ghost w-full"
              onClick={() => {
                focusAfterToggle.current = 'form';
                setConfirmingDelete(true);
              }}
            >
              Delete my account
            </button>
          ) : (
            <form
              onSubmit={deleteAccount}
              onKeyDown={(e) => {
                // Escape backs out, as it does for the dataset delete confirmation in the studio.
                if (e.key === 'Escape' && !deleting) keepAccount();
              }}
              className="space-y-3"
            >
              <p id="delete-warning" className="text-sm text-dim">
                This permanently deletes your account, your datasets, your mappings and your cognitive profile. It
                cannot be undone.
              </p>
              <label htmlFor="delete-password" className="sr-only">
                Password to confirm deletion
              </label>
              <input
                id="delete-password"
                ref={deletePasswordRef}
                className="field"
                aria-invalid={deletePasswordWrong ? true : undefined}
                aria-describedby={deleteError ? 'delete-warning delete-error' : 'delete-warning'}
                type="password"
                required
                placeholder="Your password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                autoComplete="current-password"
              />
              {deleteError && (
                <p id="delete-error" className="text-sm text-magenta" role="alert">
                  {deleteError}
                </p>
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  className="btn-ghost flex-1"
                  onClick={keepAccount}
                >
                  Keep my account
                </button>
                <button type="submit" className="btn-primary flex-1" disabled={deleting}>
                  {deleting ? 'Deleting…' : 'Delete forever'}
                </button>
              </div>
            </form>
          )}
          <p className="mt-6 text-center text-sm">
            <Link to="/studio" className="text-dim hover:text-ink">
              Back to the studio
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
