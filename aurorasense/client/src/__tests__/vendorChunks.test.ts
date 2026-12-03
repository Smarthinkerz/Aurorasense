// @vitest-environment node
import { describe, expect, it } from 'vitest';
import config from '../../vite.config';

type Group = { name: string; test: RegExp; priority: number };
const splitting = (
  config as unknown as {
    build: { rolldownOptions: { output: { codeSplitting: { groups: Group[] } } } };
  }
).build.rolldownOptions.output.codeSplitting;

// Like the bundler: the highest priority group whose test matches wins.
const groupFor = (id: string) =>
  [...splitting.groups].sort((a, b) => b.priority - a.priority).find((g) => g.test.test(id))?.name ?? null;

describe('vendor chunks', () => {
  it('puts three.js and Tone.js in their own long lived chunks', () => {
    expect(groupFor('/app/node_modules/three/build/three.module.js')).toBe('vendor-three');
    expect(groupFor('/app/node_modules/@react-three/fiber/dist/index.js')).toBe('vendor-three');
    expect(groupFor('/app/node_modules/@react-three/drei/core/Stars.js')).toBe('vendor-three');
    expect(groupFor('C:\\app\\node_modules\\three\\src\\Three.js')).toBe('vendor-three');
    expect(groupFor('/app/node_modules/tone/build/esm/index.js')).toBe('vendor-tone');
  });

  it('keeps the shared React runtime out of the three.js chunk', () => {
    // vendor-three pulls in its dependencies. If React or the store landed there, the
    // entry would statically import all of three.js on the first page load.
    const react = splitting.groups.find((g) => g.name === 'vendor-react');
    const three = splitting.groups.find((g) => g.name === 'vendor-three');
    expect(react && three && react.priority > three.priority).toBe(true);
    for (const id of [
      '/app/node_modules/react/index.js',
      '/app/node_modules/react-dom/client.js',
      '/app/node_modules/scheduler/index.js',
      '/app/node_modules/zustand/esm/index.mjs',
      '/app/node_modules/react-router/dist/index.mjs',
    ]) {
      expect(groupFor(id)).toBe('vendor-react');
    }
    expect(groupFor('/app/node_modules/threejs-unrelated/index.js')).toBeNull();
    expect(groupFor('/app/src/three/SceneRoot.tsx')).toBeNull();
  });
});
