import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SensoryPoint, SynestheticMapping } from '../types';
import { useStudio } from '../store';

export function pointColor(p: SensoryPoint): THREE.Color {
  return new THREE.Color().setHSL(p.hue / 360, p.saturation, p.lightness);
}

export function paletteColor(mapping: SynestheticMapping, t: number, l = 0.55): THREE.Color {
  const hue = (mapping.palette.baseHue + t * mapping.palette.hueSpan) % 360;
  return new THREE.Color().setHSL(hue / 360, mapping.palette.saturation, l);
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
}: {
  mapping: SynestheticMapping;
  geometry?: 'sphere' | 'box' | 'octahedron' | 'icosahedron';
  positions?: (p: SensoryPoint, i: number) => [number, number, number];
  onPointClick?: (p: SensoryPoint) => void;
  breathe?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const selected = useStudio((s) => s.selectedPoint);
  const setSelected = useStudio((s) => s.setSelectedPoint);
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

  const colors = useMemo(() => {
    const arr = new Float32Array(points.length * 3);
    points.forEach((p, i) => pointColor(p).toArray(arr, i * 3));
    return arr;
  }, [points]);

  const basePositions = useMemo(
    () => points.map((p, i) => (positions ? positions(p, i) : ([p.x, p.y, p.z] as [number, number, number]))),
    [points, positions],
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime * mapping.motion.speed;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const [x, y, z] = basePositions[i];
      const pulse = breathe ? 1 + Math.sin(t * 1.4 + i * 0.7) * 0.07 * mapping.motion.waveAmplitude : 1;
      const sel = selected === p.id ? 1.6 : 1;
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(p.size * pulse * sel);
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
      />
      <instancedBufferAttribute attach="instanceColor" args={[colors, 3]} />
    </instancedMesh>
  );
}
