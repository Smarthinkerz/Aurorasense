import { FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { api, tokenStore } from '../lib/api';
import { useAuth } from '../store';

export default function Account() {
  const user = useAuth((s) => s.user);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/auth/password', { currentPassword, newPassword });
      if (typeof res?.token === 'string') tokenStore.set(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center px-6">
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
          <h2 className="mb-3 text-sm uppercase tracking-wider text-dim">Change password</h2>
          <form onSubmit={submit} className="space-y-3">
            <label htmlFor="current-password" className="sr-only">
              Current password
            </label>
            <input
              id="current-password"
              className="field"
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
              className="field"
              type="password"
              required
              minLength={8}
              maxLength={200}
              placeholder="New password (8+ characters)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
            />
            <label htmlFor="confirm-password" className="sr-only">
              Confirm new password
            </label>
            <input
              id="confirm-password"
              className="field"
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
              <p className="text-sm text-magenta" role="alert">
                {error}
              </p>
            )}
            {saved && (
              <p className="text-sm text-aurora" role="status">
                Your password was changed. Use the new one next time you sign in.
              </p>
            )}
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'One moment…' : 'Change password'}
            </button>
          </form>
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
