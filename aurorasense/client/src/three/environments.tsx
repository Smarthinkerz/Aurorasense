import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line, Sparkles, Stars } from '@react-three/drei';
import * as THREE from 'three';
import type { SensoryPoint, SynestheticMapping } from '../types';
import { SensoryInstances, paletteColor, pointColor } from './shared';
import { sceneTime, useSceneReducedMotion } from '../lib/motion';
import { TERRAIN_MIN_EXTENT, geoCell, geoPositions, oceanPositions, terrainSize } from './layout';

interface EnvProps {
  mapping: SynestheticMapping;
  onPointClick?: (p: SensoryPoint) => void;
}

/* ------------------------------ DataScape ------------------------------ */
// Rolling terrain: elevation is inverse-distance-weighted interpolation of the
// data points' Y values, so the landscape literally is the dataset.

export function DataScape({ mapping, onPointClick }: EnvProps) {
  const { extent, segments } = useMemo(() => terrainSize(mapping.points), [mapping.points]);
  const terrain = useMemo(() => {
    const geo = new THREE.PlaneGeometry(extent, extent, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const low = paletteColor(mapping, 0.05, 0.16);
    const high = paletteColor(mapping, 0.9, 0.5);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      let num = 0;
      let den = 0;
      for (const p of mapping.points) {
        const d2 = (x - p.x) ** 2 + (z - p.z) ** 2 + 4;
        const w = 1 / (d2 * d2);
        num += w * p.y;
        den += w;
      }
      const h = den ? (num / den) * 0.55 : 0;
      pos.setY(i, h);
      const c = low.clone().lerp(high, Math.min(1, h / 8));
      c.toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [mapping, extent, segments]);
  const sparkleSpread = (40 * extent) / TERRAIN_MIN_EXTENT;
  const reduced = useSceneReducedMotion();

  return (
    <>
      <fog attach="fog" args={['#05070f', 30, 90]} />
      <group>
        <mesh geometry={terrain} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.9} metalness={0.05} />
        </mesh>
        <SensoryInstances mapping={mapping} onPointClick={onPointClick} />
        <Sparkles count={Math.round(80 * mapping.motion.particleDensity)} scale={[sparkleSpread, 14, sparkleSpread]} size={2} speed={reduced ? 0 : mapping.motion.speed * 0.5} color={paletteColor(mapping, 0.5, 0.75)} />
      </group>
    </>
  );
}

/* ------------------------------ Neural Web ----------------------------- */
// Nodes linked to their nearest neighbours and category siblings.

export function NeuralWeb({ mapping, onPointClick }: EnvProps) {
  const links = useMemo(() => {
    const pts = mapping.points;
    const segments: [THREE.Vector3, THREE.Vector3, THREE.Color][] = [];
    for (let i = 0; i < pts.length; i++) {
      // nearest neighbour link
      let best = -1;
      let bestD = Infinity;
      for (let j = 0; j < pts.length; j++) {
        if (i === j) continue;
        const d = (pts[i].x - pts[j].x) ** 2 + (pts[i].y - pts[j].y) ** 2 + (pts[i].z - pts[j].z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      }
      if (best > i) {
        segments.push([
          new THREE.Vector3(pts[i].x, pts[i].y, pts[i].z),
          new THREE.Vector3(pts[best].x, pts[best].y, pts[best].z),
          pointColor(pts[i]).lerp(pointColor(pts[best]), 0.5),
        ]);
      }
      // sequential link (data order = signal path)
      if (i < pts.length - 1 && segments.length < 900) {
        segments.push([
          new THREE.Vector3(pts[i].x, pts[i].y, pts[i].z),
          new THREE.Vector3(pts[i + 1].x, pts[i + 1].y, pts[i + 1].z),
          pointColor(pts[i]).multiplyScalar(0.6),
        ]);
      }
    }
    return segments;
  }, [mapping]);

  return (
    <>
      <fog attach="fog" args={['#05070f', 40, 110]} />
      <group>
        {links.map(([a, b, c], i) => (
          <Line key={i} points={[a, b]} color={c} transparent opacity={0.35} lineWidth={1} />
        ))}
        <SensoryInstances mapping={mapping} geometry="icosahedron" onPointClick={onPointClick} />
      </group>
    </>
  );
}

/* ----------------------------- Ocean Depths ---------------------------- */
// Depth = data order (time). Points drift like bioluminescent life.

/** Ocean point glow, point size multiplier and water surface opacity. */
export const OCEAN_GLOW = 0.6;
export const OCEAN_POINT_SCALE = 1.3;
export const OCEAN_SURFACE_OPACITY = 0.3;

export function OceanDepths({ mapping, onPointClick }: EnvProps) {
  const group = useRef<THREE.Group>(null);
  const reduced = useSceneReducedMotion();
  useFrame(({ clock }) => {
    if (group.current) group.current.position.y = Math.sin(sceneTime(clock.elapsedTime, reduced) * 0.3) * 0.4 * mapping.motion.waveAmplitude;
  });
  const positions = useMemo(() => oceanPositions(mapping.points.length), [mapping]);
  return (
    <>
      {/* Starts past the nearest points so the deepest rows stay readable. */}
      <fog attach="fog" args={['#03182b', 20, 100]} />
      <color attach="background" args={['#03182b']} />
      <group ref={group}>
        {/* Bioluminescent: points glow in their own color and read larger
            through the water and fog. */}
        <SensoryInstances mapping={mapping} positions={positions} onPointClick={onPointClick} glow={OCEAN_GLOW} scale={OCEAN_POINT_SCALE} />
        <Sparkles count={Math.round(160 * mapping.motion.particleDensity)} scale={[36, 44, 36]} size={1.6} speed={reduced ? 0 : 0.25} color="#7fd4ff" opacity={0.5} />
        <mesh position={[0, 9, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[140, 140]} />
          <meshBasicMaterial color="#0a2f4d" transparent opacity={OCEAN_SURFACE_OPACITY} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </>
  );
}

/* ----------------------------- Cosmic Field ---------------------------- */

export function CosmicField({ mapping, onPointClick }: EnvProps) {
  const reduced = useSceneReducedMotion();
  const halo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = Math.round(600 * mapping.motion.particleDensity) + 200;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 30 + Math.random() * 50;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph) * 0.5;
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      paletteColor(mapping, Math.random(), 0.6).toArray(col, i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [mapping]);

  return (
    <>
      <color attach="background" args={['#020208']} />
      <group>
        <Stars radius={90} depth={40} count={2500} factor={3} fade speed={reduced ? 0 : mapping.motion.speed * 0.6} />
        <points geometry={halo}>
          <pointsMaterial size={0.5} vertexColors transparent opacity={0.8} sizeAttenuation blending={THREE.AdditiveBlending} depthWrite={false} />
        </points>
        <SensoryInstances mapping={mapping} geometry="octahedron" onPointClick={onPointClick} />
      </group>
    </>
  );
}

/* --------------------------- Abstract Geometric ------------------------ */
// A strict grid of columns: height = value. The most "readable" environment.

export function GeoAbstract({ mapping, onPointClick }: EnvProps) {
  const positions = useMemo(() => geoPositions(mapping.points.length), [mapping]);

  return (
    <>
      <fog attach="fog" args={['#05070f', 35, 95]} />
      <group>
        <gridHelper args={[80, 40, '#1c2536', '#11182a']} position={[0, 0, 0]} />
        <GeoColumns mapping={mapping} />
        <SensoryInstances mapping={mapping} geometry="box" positions={positions} onPointClick={onPointClick} breathe={false} />
      </group>
    </>
  );
}

function GeoColumns({ mapping }: { mapping: SynestheticMapping }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const n = mapping.points.length;

  const colors = useMemo(() => {
    const arr = new Float32Array(n * 3);
    mapping.points.forEach((p, i) => pointColor(p).multiplyScalar(0.4).toArray(arr, i * 3));
    return arr;
  }, [mapping, n]);

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mapping.points.forEach((p, i) => {
      const [x, z] = geoCell(i, n);
      const h = Math.max(0.15, p.y * 0.5);
      dummy.position.set(x, h / 2, z);
      dummy.scale.set(0.7, h, 0.7);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.6} metalness={0.2} transparent opacity={0.85} />
      <instancedBufferAttribute attach="instanceColor" args={[colors, 3]} />
    </instancedMesh>
  );
}

export const ENV_COMPONENTS = {
  datascape: DataScape,
  neuralweb: NeuralWeb,
  ocean: OceanDepths,
  cosmic: CosmicField,
  geometric: GeoAbstract,
} as const;
