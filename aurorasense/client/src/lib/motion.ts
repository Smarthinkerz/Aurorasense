import { createContext, useContext, useEffect, useState } from 'react';

/** The operating system setting for people who get dizzy or distracted by movement. */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function query(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia(REDUCED_MOTION_QUERY);
}

/** True while the viewer asks for reduced motion. Follows the setting live. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const mq = query();
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * Carries the setting into a react-three-fiber Canvas. Provided inside the Canvas so it
 * does not depend on context bridging.
 */
export const ReducedMotionContext = createContext(false);

export function useSceneReducedMotion(): boolean {
  return useContext(ReducedMotionContext);
}

/** Scene time for ambient animation: frozen at zero when motion is reduced. */
export function sceneTime(elapsed: number, reduced: boolean): number {
  return reduced ? 0 : elapsed;
}

/** Where the landing page remembers that the visitor paused the hero animation. */
export const HERO_PAUSED_KEY = 'aurorasense.heroPaused';

export function readHeroPaused(): boolean {
  try {
    return window.localStorage.getItem(HERO_PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeHeroPaused(paused: boolean): void {
  try {
    if (paused) window.localStorage.setItem(HERO_PAUSED_KEY, '1');
    else window.localStorage.removeItem(HERO_PAUSED_KEY);
  } catch {
    // Storage can be blocked; the choice then lasts for this visit only.
  }
}
