import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './store';
import Landing from './pages/Landing';
import AuthPage from './pages/AuthPage';

// Studio carries three.js and Tone.js, so it loads only when opened.
const Onboarding = lazy(() => import('./pages/Onboarding'));
const Studio = lazy(() => import('./pages/Studio'));
const Account = lazy(() => import('./pages/Account'));

/**
 * First stop for keyboard and screen reader users on every page: jumps past the header
 * and navigation to the page's main region. Hidden until it has keyboard focus.
 */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-panel focus:px-4 focus:py-2 focus:text-sm focus:text-ink"
      onClick={(e) => {
        const main = document.querySelector('main');
        if (!main) return;
        e.preventDefault();
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
        main.focus();
      }}
    >
      Skip to main content
    </a>
  );
}

function PageLoading() {
  return (
    <div className="grid h-screen place-items-center text-dim">
      <p>Loading…</p>
    </div>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) {
    return (
      <div className="grid h-screen place-items-center text-dim">
        <p>Loading your session…</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" state={{ from: location.pathname }} replace />;
  return <Suspense fallback={<PageLoading />}>{children}</Suspense>;
}

export default function App() {
  const loadSession = useAuth((s) => s.loadSession);
  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  return (
    <>
      <SkipLink />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route
          path="/onboarding"
          element={
            <Protected>
              <Onboarding />
            </Protected>
          }
        />
        <Route
          path="/studio"
          element={
            <Protected>
              <Studio />
            </Protected>
          }
        />
        <Route
          path="/account"
          element={
            <Protected>
              <Account />
            </Protected>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
