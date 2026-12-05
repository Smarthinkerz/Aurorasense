import { describe, expect, it } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import * as THREE from 'three';
import { ENV_COMPONENTS, OCEAN_GLOW, OCEAN_POINT_SCALE } from '../three/environments';
import { withGlow } from '../three/shared';
import type { SensoryPoint, SynestheticMapping } from '../types';

// Ocean Depths points used to sit dim behind the water surface and the fog.
// They now glow in their own color and are drawn a little larger. The other
// environments keep their look.

const point = (i: number): SensoryPoint => ({
  id: i,
  x: (i - 2) * 4,
  y: 2 + i,
  z: (2 - i) * 3,
  size: 1,
  hue: 40 * i,
  saturation: 0.6,
  lightness: 0.5,
  note: 'C4',
  velocity: 0.7,
  label: `Row ${i}`,
  value: i,
  category: null,
});

const mapping = (environment: SynestheticMapping['environment']): SynestheticMapping => ({
  environment,
  seed: 1,
  dimensions: { x: 'a', y: 'b', size: null, color: null, sound: null, label: null },
  palette: { baseHue: 0.5, hueSpan: 0.3, saturation: 0.6, lightnessRange: [0.4, 0.7] },
  // No pulse, so instance scales are exact.
  motion: { speed: 1, particleDensity: 0.5, waveAmplitude: 0 },
  audio: { scale: ['C4', 'E4', 'G4'], tempoBpm: 90, reverb: 0.3, baseOctave: 4 },
  points: Array.from({ length: 6 }, (_, i) => point(i)),
  narrative: '',
  stats: { rowCount: 6, numericColumns: 2, categoricalColumns: 0 },
});

const FRAGMENT = 'void main() {\n#include <emissivemap_fragment>\n#include <lights_fragment_begin>\n}';

describe('withGlow', () => {
  it('adds the per point color to the emissive light after the emissive chunk', () => {
    const out = withGlow(FRAGMENT, 0.6);
    expect(out).toContain('totalEmissiveRadiance += vColor.rgb * 0.600;');
    expect(out.indexOf('totalEmissiveRadiance +=')).toBeGreaterThan(out.indexOf('#include <emissivemap_fragment>'));
    expect(out.indexOf('totalEmissiveRadiance +=')).toBeLessThan(out.indexOf('#include <lights_fragment_begin>'));
    expect(out).toMatch(/#ifdef USE_COLOR[\s\S]*#endif/);
  });

  it('leaves the shader alone for no glow or an unknown shader', () => {
    expect(withGlow(FRAGMENT, 0)).toBe(FRAGMENT);
    expect(withGlow(FRAGMENT, Number.NaN)).toBe(FRAGMENT);
    expect(withGlow('void main() {}', 0.6)).toBe('void main() {}');
  });
});

async function pointMesh(id: keyof typeof ENV_COMPONENTS) {
  const Env = ENV_COMPONENTS[id];
  const r = await ReactThreeTestRenderer.create(<Env mapping={mapping(id)} />);
  await r.advanceFrames(1, 0.016);
  const meshes: THREE.InstancedMesh[] = [];
  (r.scene.instance as THREE.Scene).traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (m.isInstancedMesh && m.instanceColor && m.count === 6) meshes.push(m);
  });
  // The points are the last instanced mesh (Abstract Geometric draws columns first).
  return { r, mesh: meshes[meshes.length - 1] };
}

function compiled(material: THREE.Material): string {
  const shader = { fragmentShader: FRAGMENT, vertexShader: '', uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.fragmentShader;
}

describe('Ocean Depths points', () => {
  it('glow in their own color and use their own shader program', async () => {
    const { r, mesh } = await pointMesh('ocean');
    const material = mesh.material as THREE.MeshStandardMaterial;
    expect(compiled(material)).toContain(`vColor.rgb * ${OCEAN_GLOW.toFixed(3)}`);
    expect(material.customProgramCacheKey()).toContain('glow');
    await r.unmount();
  });

  it('are drawn larger than their data size', async () => {
    const { r, mesh } = await pointMesh('ocean');
    const m = new THREE.Matrix4();
    const s = new THREE.Vector3();
    mesh.getMatrixAt(0, m);
    m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
    expect(s.x).toBeCloseTo(OCEAN_POINT_SCALE, 5);
    await r.unmount();
  });

  for (const id of ['datascape', 'neuralweb', 'cosmic', 'geometric'] as const) {
    it(`${id} points keep the plain material and their data size`, async () => {
      const { r, mesh } = await pointMesh(id);
      expect(compiled(mesh.material as THREE.Material)).toBe(FRAGMENT);
      const m = new THREE.Matrix4();
      const s = new THREE.Vector3();
      mesh.getMatrixAt(0, m);
      m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
      expect(s.y).toBeCloseTo(1, 5);
      await r.unmount();
    });
  }
});
