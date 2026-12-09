import { FormEvent, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { useAuth } from '../store';

export default function AuthPage() {
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const setSession = useAuth((s) => s.setSession);
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string } };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await api.post('/auth/register', { email, password, name: name || undefined })
          : await api.post('/auth/login', { email, password });
      setSession(res.token, res.user, res.hasProfile === true);
      navigate(mode === 'register' ? '/onboarding' : (location.state?.from ?? '/studio'), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      // The submit button is disabled while busy, which drops focus. Put it back where the
      // person most likely needs to correct something: the password to retry a sign in,
      // the email when an account could not be created.
      (mode === 'login' ? passwordRef : emailRef).current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main" className="grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-sm">
        <Link to="/" className="font-display mb-8 block text-center text-lg">
          aurora<span className="aurora-text">sense</span>
        </Link>
        <div className="card p-6">
          <h1 className="sr-only">{mode === 'login' ? 'Sign in to AuroraSense' : 'Create your AuroraSense account'}</h1>
          <div className="mb-6 grid grid-cols-2 rounded-full border border-line p-1 text-sm" role="group" aria-label="Account mode">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                aria-pressed={mode === m}
                className={`rounded-full py-1.5 transition-colors ${mode === m ? 'bg-panel-2 text-ink' : 'text-dim'}`}
              >
                {m === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="space-y-3">
            {mode === 'register' && (
              <>
                <label htmlFor="auth-name" className="sr-only">
                  Name
                </label>
                <input
                  id="auth-name"
                  className="field"
                  placeholder="Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  maxLength={80}
                />
              </>
            )}
            <label htmlFor="auth-email" className="sr-only">
              Email
            </label>
            <input
              id="auth-email"
              ref={emailRef}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'auth-error' : undefined}
              className="field"
              type="email"
              required
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
            <label htmlFor="auth-password" className="sr-only">
              Password
            </label>
            <input
              id="auth-password"
              ref={passwordRef}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'auth-password-hint auth-error' : 'auth-password-hint'}
              className="field"
              type="password"
              required
              minLength={8}
              placeholder="Password (8+ characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            />
            <p id="auth-password-hint" className={mode === 'register' ? 'text-xs text-dim' : 'sr-only'}>
              At least 8 characters.
            </p>
            {error && (
              <p id="auth-error" className="text-sm text-magenta" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'One moment…' : mode === 'register' ? 'Create account' : 'Sign in'}
            </button>
          </form>
          {mode === 'register' && (
            <p className="mt-4 text-center text-xs text-dim">
              Free plan: 3 uploads a month, 2 environments. No card needed.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
