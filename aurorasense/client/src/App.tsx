import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './store';
import Landing from './pages/Landing';
import AuthPage from './pages/AuthPage';

// Studio carries three.js and Tone.js, so it loads only when opened.
const Onboarding = lazy(() => import('./pages/Onboarding'));
const Studio = lazy(() => import('./pages/Studio'));
const Account = lazy(() => import('./pages/Account'));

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
  );
}
