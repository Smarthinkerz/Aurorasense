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
    // Safari before 14 only has the older addListener API.
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
    return undefined;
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
/** Where the Studio remembers that the viewer asked for a calm (still) scene. */
export const CALM_SCENE_KEY = 'aurorasense.calmScene';

/** Reads a remembered on/off choice. Off when storage is blocked or empty. */
export function readMotionChoice(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** Remembers an on/off choice. When storage is blocked it lasts for this visit only. */
export function writeMotionChoice(key: string, on: boolean): void {
  try {
    if (on) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    // Storage can be blocked; the choice then lasts for this visit only.
  }
}

export const readHeroPaused = (): boolean => readMotionChoice(HERO_PAUSED_KEY);
export const writeHeroPaused = (paused: boolean): void => writeMotionChoice(HERO_PAUSED_KEY, paused);
