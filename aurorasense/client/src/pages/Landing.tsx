import { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { readHeroPaused, useReducedMotion, writeHeroPaused } from '../lib/motion';
import { useAuth } from '../store';
import type { TierSpec } from '../types';

// The 3D hero pulls in three.js; load it after the page copy is on screen.
const HeroAurora = lazy(() => import('../three/SceneRoot').then((m) => ({ default: m.HeroAurora })));

const SENSES = [
  {
    title: 'See sound in the numbers',
    body: 'Every value gets a place, a color, and a pitch on a scale tuned to you. A revenue dip is a fall in the melody. A category is a hue you learn to recognize.',
  },
  {
    title: 'Five worlds, one dataset',
    body: 'Walk your data as rolling terrain, a neural web, an ocean descent, a star field, or a strict geometric grid. The mapping stays consistent, so your intuition transfers.',
  },
  {
    title: 'A language that is yours',
    body: 'A 15-question cognitive profile shapes palette width, motion, density, and musical scale. The same file renders differently for you than for anyone else, and the same way for you every time.',
  },
  {
    title: 'A world that moves',
    body: 'On Pro, switch on live mode and your scene keeps moving in real time over WebSockets, driven by a simulated feed built from your dataset\'s own ranges.',
  },
];

export default function Landing() {
  const user = useAuth((s) => s.user);
  const reducedMotion = useReducedMotion();
  const [heroPaused, setHeroPaused] = useState(readHeroPaused);
  const toggleHero = () => {
    setHeroPaused((p) => {
      writeHeroPaused(!p);
      return !p;
    });
  };
  const [tiers, setTiers] = useState<TierSpec[]>([]);
  const [tiersState, setTiersState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    api
      .get('/billing/tiers')
      .then((r) => {
        if (cancelled) return;
        const list: TierSpec[] = Array.isArray(r?.tiers) ? r.tiers : [];
        setTiers(list);
        setTiersState(list.length > 0 ? 'ready' : 'error');
      })
      .catch(() => {
        if (!cancelled) setTiersState('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-5 min-[360px]:gap-3 min-[360px]:px-4 sm:px-6">
        <span className="font-display shrink-0 text-sm tracking-wide min-[360px]:text-base sm:text-lg">
          aurora<span className="aurora-text">sense</span>
        </span>
        <nav aria-label="Main" className="flex items-center gap-1.5 min-[360px]:gap-2 sm:gap-3">
          <a href="#pricing" className="hidden text-sm text-dim hover:text-ink sm:inline">
            Pricing
          </a>
          {user ? (
            <Link to="/studio" className="btn-primary whitespace-nowrap !px-3 min-[360px]:!px-3.5 sm:!px-5">
              Open Studio
            </Link>
          ) : (
            <>
              <Link to="/auth" className="btn-ghost whitespace-nowrap !px-3 min-[360px]:!px-3.5 sm:!px-5">
                Sign in
              </Link>
              <Link to="/auth?mode=register" className="btn-primary whitespace-nowrap !px-3 min-[360px]:!px-3.5 sm:!px-5">
                Start free
              </Link>
            </>
          )}
        </nav>
      </header>

      <main id="main">
        {/* Hero — the aurora ribbon is a real sample dataset */}
        <section className="relative mx-auto max-w-6xl px-6">
          <div className="pointer-events-none absolute inset-x-0 top-8 -z-0 h-[420px] opacity-90">
            <Suspense fallback={null}>
              <HeroAurora paused={heroPaused} />
            </Suspense>
          </div>
          {/* The ribbon moves on its own, so visitors can stop it. Hidden when the system already holds it still. */}
          {!reducedMotion && (
            <button
              type="button"
              onClick={toggleHero}
              className="absolute top-10 right-6 z-20 rounded-full border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-dim backdrop-blur hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {heroPaused ? 'Play animation' : 'Pause animation'}
            </button>
          )}
          <div className="relative z-10 pt-24 pb-16 text-center">
            <p className="mb-4 text-xs uppercase tracking-[0.3em] text-dim">synesthetic data intelligence</p>
            <h1 className="font-display mx-auto max-w-3xl text-4xl leading-tight font-light sm:text-6xl">
              Your data has a <span className="aurora-text">shape</span>, a color,
              <br className="hidden sm:block" /> and a sound.
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-dim">
              AuroraSense converts CSV files, Excel workbooks, cells pasted from a spreadsheet, JSON, and plain text into navigable 3D worlds with personalized color
              and music, so patterns surface before you ask for them. The ribbon above is shaped by a small sample
              series. Yours is next.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link to={user ? '/studio' : '/auth?mode=register'} className="btn-primary">
                Turn a file into a world
              </Link>
              <a href="#senses" className="btn-ghost">
                How it works
              </a>
            </div>
          </div>
        </section>

        {/* Senses */}
        <section id="senses" aria-labelledby="senses-heading" className="mx-auto max-w-6xl px-6 py-20">
          <h2 id="senses-heading" className="sr-only">
            How it works
          </h2>
          <div className="grid gap-5 sm:grid-cols-2">
            {SENSES.map((s) => (
              <article key={s.title} className="card p-6">
                <h3 className="font-display text-base font-normal">{s.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-dim">{s.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" aria-labelledby="pricing-heading" className="mx-auto max-w-6xl px-6 pb-24">
          <h2 id="pricing-heading" className="font-display mb-8 text-center text-2xl font-light">Pricing</h2>
          {tiersState !== 'ready' && (
            <p className="text-center text-sm text-dim" role="status">
              {tiersState === 'loading'
                ? 'Loading plans…'
                : 'Plans could not be loaded right now. Refresh the page to try again.'}
            </p>
          )}
          <ul role="list" aria-label="Plans" className="grid gap-5 md:grid-cols-3">
            {tiers.map((t) => (
              <li
                key={t.name}
                aria-labelledby={`plan-${t.name}`}
                className={`card p-6 ${t.name === 'pro' ? 'border-aurora/50' : ''}`}
              >
                <div className="flex items-baseline justify-between">
                  <h3 id={`plan-${t.name}`} className="font-display text-lg font-normal">
                    {t.label}
                  </h3>
                  <p className="text-xl">
                    ${t.monthlyPriceUsd}
                    <span className="text-sm text-dim" aria-hidden="true">
                      /mo
                    </span>
                    <span className="sr-only"> per month</span>
                  </p>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-dim" aria-label={`What ${t.label} includes`}>
                  <li>{t.uploadsPerMonth === null ? 'Unlimited uploads' : `${t.uploadsPerMonth} uploads a month`}</li>
                  <li>{t.environments === 'all' ? 'All five environments' : `${t.environments.length} environments`}</li>
                  <li>{t.realtime ? 'Live mode with a simulated real-time feed' : 'Static datasets'}</li>
                  <li>{t.export4k ? 'Image exports + video capture' : 'Image exports'}</li>
                </ul>
                <Link to={user ? '/studio' : '/auth?mode=register'} className={`mt-6 w-full ${t.name === 'pro' ? 'btn-primary' : 'btn-ghost'}`}>
                  {t.name === 'free' ? 'Start free' : `Get ${t.label}`}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-line px-4 py-8 text-center text-xs text-dim">
        AuroraSense · Built for people who think in more than one sense.
      </footer>
    </div>
  );
}
