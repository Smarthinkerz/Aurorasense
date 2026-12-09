import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SensoryPoint, SynestheticMapping } from '../types';
import { useStudio } from '../store';
import { sceneTime, useSceneReducedMotion } from '../lib/motion';

export function pointColor(p: SensoryPoint): THREE.Color {
  return new THREE.Color().setHSL(p.hue / 360, p.saturation, p.lightness);
}

export function paletteColor(mapping: SynestheticMapping, t: number, l = 0.55): THREE.Color {
  const hue = (mapping.palette.baseHue + t * mapping.palette.hueSpan) % 360;
  return new THREE.Color().setHSL(hue / 360, mapping.palette.saturation, l);
}

/** How far the selected point's color moves toward white (0 none, 1 white). */
export const SELECTED_WHITEN = 0.55;

/**
 * Per instance colors for a point cloud. The selected point is lifted toward
 * white so it stands out from its neighbors even when every point glows.
 */
export function instanceColors(points: SensoryPoint[], selectedId: number | null): Float32Array {
  const arr = new Float32Array(points.length * 3);
  const white = new THREE.Color(1, 1, 1);
  points.forEach((p, i) => {
    const c = pointColor(p);
    if (p.id === selectedId) c.lerp(white, SELECTED_WHITEN);
    c.toArray(arr, i * 3);
  });
  return arr;
}

/**
 * Adds each point's own color to its emitted light, so points glow in their
 * color instead of relying only on the scene lights. Inserted after three.js
 * computes the emissive term of the standard material; vColor carries the
 * per instance color whenever instance colors are set.
 */
export function withGlow(fragmentShader: string, strength: number): string {
  const anchor = '#include <emissivemap_fragment>';
  if (!(strength > 0) || !fragmentShader.includes(anchor)) return fragmentShader;
  return fragmentShader.replace(
    anchor,
    `${anchor}\n#ifdef USE_COLOR\n\ttotalEmissiveRadiance += vColor.rgb * ${strength.toFixed(3)};\n#endif`,
  );
}

/**
 * Instanced point cloud used by every environment. Handles per-point colour,
 * pulse animation (live ticks), selection highlight, and click → sonify.
 */
export function SensoryInstances({
  mapping,
  geometry = 'sphere',
  positions,
  onPointClick,
  breathe = true,
  glow = 0,
  scale = 1,
}: {
  mapping: SynestheticMapping;
  geometry?: 'sphere' | 'box' | 'octahedron' | 'icosahedron';
  positions?: (p: SensoryPoint, i: number) => [number, number, number];
  onPointClick?: (p: SensoryPoint) => void;
  breathe?: boolean;
  /** Emitted light in each point's own color, 0 for none. */
  glow?: number;
  /** Multiplies every point's size. */
  scale?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const selected = useStudio((s) => s.selectedPoint);
  const setSelected = useStudio((s) => s.setSelectedPoint);
  const reduced = useSceneReducedMotion();
  const points = mapping.points;

  const geo = useMemo(() => {
    switch (geometry) {
      case 'box':
        return new THREE.BoxGeometry(1, 1, 1);
      case 'octahedron':
        return new THREE.OctahedronGeometry(0.7);
      case 'icosahedron':
        return new THREE.IcosahedronGeometry(0.7, 1);
      default:
        return new THREE.SphereGeometry(0.5, 20, 20);
    }
  }, [geometry]);

  const colors = useMemo(() => instanceColors(points, null), [points]);
  const colorAttr = useRef<THREE.InstancedBufferAttribute>(null);

  // Rewrite the colors in place when the selection changes; a new array would
  // not reach the GPU because the attribute is created once.
  useLayoutEffect(() => {
    const attr = colorAttr.current;
    if (!attr) return;
    (attr.array as Float32Array).set(instanceColors(points, selected));
    attr.needsUpdate = true;
  }, [points, selected, colors]);

  const basePositions = useMemo(
    () => points.map((p, i) => (positions ? positions(p, i) : ([p.x, p.y, p.z] as [number, number, number]))),
    [points, positions],
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);

  const glowProps = useMemo(
    () =>
      glow > 0
        ? {
            onBeforeCompile: (shader: { fragmentShader: string }) => {
              shader.fragmentShader = withGlow(shader.fragmentShader, glow);
            },
            customProgramCacheKey: () => `aurora-glow-${glow}`,
          }
        : {},
    [glow],
  );

  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = sceneTime(clock.elapsedTime, reduced) * mapping.motion.speed;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const [x, y, z] = basePositions[i];
      const pulse = breathe ? 1 + Math.sin(t * 1.4 + i * 0.7) * 0.07 * mapping.motion.waveAmplitude : 1;
      const sel = selected === p.id ? 1.6 : 1;
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(p.size * scale * pulse * sel);
      dummy.rotation.set(0, geometry === 'sphere' ? 0 : t * 0.3 + i, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={ref}
      args={[geo, undefined, points.length]}
      onClick={(e) => {
        e.stopPropagation();
        const i = e.instanceId;
        if (i === undefined) return;
        setSelected(points[i].id === selected ? null : points[i].id);
        onPointClick?.(points[i]);
      }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = 'auto')}
    >
      <meshStandardMaterial
        vertexColors={false}
        roughness={0.35}
        metalness={0.15}
        emissiveIntensity={0.5}
        toneMapped={false}
        {...glowProps}
      />
      <instancedBufferAttribute ref={colorAttr} attach="instanceColor" args={[colors, 3]} />
    </instancedMesh>
  );
}
