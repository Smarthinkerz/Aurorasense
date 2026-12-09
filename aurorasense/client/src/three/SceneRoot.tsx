import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { SensoryPoint, SynestheticMapping } from '../types';
import { ENV_COMPONENTS } from './environments';
import { STUDIO_CAMERA_BASE, STUDIO_FOV, pullbackForPoints, shiftedFog, studioCameraBase } from './framing';
import { worldPositions } from './layout';
import { ReducedMotionContext, sceneTime, useReducedMotion, useSceneReducedMotion } from '../lib/motion';

const ORBIT_MAX_DISTANCE = 90;

/**
 * Pulls the camera back on portrait screens and for spread out data, so every
 * point stays in frame. Fog moves back by the same distance.
 */
function FitCameraToWorld({ mapping }: { mapping: SynestheticMapping }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { update?: () => void; maxDistance?: number } | null;
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const aspect = height > 0 ? width / height : 0;
  const points = useMemo(() => worldPositions(mapping), [mapping]);
  const base = useMemo(() => studioCameraBase(aspect), [aspect]);
  const factor = useMemo(() => (aspect ? pullbackForPoints(points, base, aspect) : 1), [points, base, aspect]);
  useEffect(() => {
    if (!aspect) return;
    camera.position.set(base[0] * factor, base[1] * factor, base[2] * factor);
    camera.lookAt(0, 0, 0);
    if (controls) controls.maxDistance = Math.max(ORBIT_MAX_DISTANCE, Math.hypot(...base) * factor * 1.4);
    controls?.update?.();
  }, [aspect, base, factor, camera, controls]);
  // Fog is attached by the environment; remember its tuned range once and shift it.
  const fogBase = useRef(new WeakMap<THREE.Fog, [number, number]>());
  useFrame(({ scene }) => {
    const fog = scene.fog;
    if (!(fog instanceof THREE.Fog)) return;
    let range = fogBase.current.get(fog);
    if (!range) {
      range = [fog.near, fog.far];
      fogBase.current.set(fog, range);
    }
    [fog.near, fog.far] = shiftedFog(range[0], range[1], STUDIO_CAMERA_BASE, factor);
  });
  return null;
}

export function SceneRoot({
  mapping,
  onPointClick,
  onCanvasReady,
  calm = false,
}: {
  mapping: SynestheticMapping;
  onPointClick?: (p: SensoryPoint) => void;
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
  /** The viewer's Calm scene choice in the Studio: holds ambient motion still like the system setting. */
  calm?: boolean;
}) {
  const Env = ENV_COMPONENTS[mapping.environment];
  // Ambient drift, pulsing and spinning stop when the viewer asks for reduced motion,
  // either in the system settings or with Calm scene. Orbiting, selection, live updates
  // and playback still work.
  const reducedMotion = useReducedMotion() || calm;
  return (
    <Canvas
      key={mapping.environment + mapping.seed}
      dpr={[1, 2]}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      camera={{ position: [...STUDIO_CAMERA_BASE], fov: STUDIO_FOV }}
      onCreated={({ gl }) => onCanvasReady?.(gl.domElement)}
    >
      <color attach="background" args={['#05070f']} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[12, 20, 8]} intensity={1.1} />
      <pointLight position={[-14, 10, -10]} intensity={0.6} color="#9d8cff" />
      <ReducedMotionContext.Provider value={reducedMotion}>
        <Suspense fallback={null}>
          <Env mapping={mapping} onPointClick={onPointClick} />
        </Suspense>
      </ReducedMotionContext.Provider>
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxDistance={ORBIT_MAX_DISTANCE} minDistance={4} />
      <FitCameraToWorld mapping={mapping} />
    </Canvas>
  );
}

/* -------------------- Landing hero: the aurora ribbon ------------------- */
// The signature element: a flowing aurora surface whose crest heights come
// from a real sample dataset — the product demo is the hero.

const SAMPLE = [12, 18, 9, 24, 31, 22, 40, 35, 52, 44, 61, 58];

function AuroraRibbon() {
  const ref = useRef<THREE.Mesh>(null);
  const reduced = useSceneReducedMotion();
  const geo = useMemo(() => new THREE.PlaneGeometry(44, 14, 120, 28), []);
  const base = useMemo(() => Float32Array.from(geo.attributes.position.array), [geo]);

  useFrame(({ clock }) => {
    const t = sceneTime(clock.elapsedTime, reduced);
    const pos = ref.current?.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      const dataT = (x / 44 + 0.5) * (SAMPLE.length - 1);
      const i0 = Math.floor(dataT);
      const frac = dataT - i0;
      const v = SAMPLE[i0] * (1 - frac) + SAMPLE[Math.min(SAMPLE.length - 1, i0 + 1)] * frac;
      const crest = (v / 61) * 3.2;
      pos.setZ(i, Math.sin(x * 0.35 + t * 0.9) * 0.7 + Math.sin(y * 0.8 + t * 0.6) * 0.5 + crest * Math.exp(-((y - 2) ** 2) / 18));
    }
    pos.needsUpdate = true;
    ref.current!.geometry.computeVertexNormals();
  });

  const colors = useMemo(() => {
    const arr = new Float32Array(geo.attributes.position.count * 3);
    const a = new THREE.Color('#4fe3c1');
    const b = new THREE.Color('#9d8cff');
    const c = new THREE.Color('#ff6ec7');
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const t = (geo.attributes.position.getX(i) / 44 + 0.5) as number;
      const col = t < 0.5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(c, (t - 0.5) * 2);
      col.toArray(arr, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return arr;
  }, [geo]);
  void colors;

  return (
    <mesh ref={ref} geometry={geo} rotation={[-Math.PI / 2.6, 0, 0]} position={[0, 0.5, 0]}>
      <meshStandardMaterial vertexColors transparent opacity={0.85} side={THREE.DoubleSide} roughness={0.4} emissiveIntensity={0.4} wireframe />
    </mesh>
  );
}

/** The ribbon and its lights. Exported so tests can drive frames without WebGL. */
export function HeroAuroraScene({ still }: { still: boolean }) {
  return (
    <>
      <ambientLight intensity={0.7} />
      <pointLight position={[0, 8, 6]} intensity={1.2} color="#9d8cff" />
      <ReducedMotionContext.Provider value={still}>
        <AuroraRibbon />
      </ReducedMotionContext.Provider>
    </>
  );
}

/**
 * The landing hero. It holds still when the system asks for reduced motion or when the
 * visitor pauses it with the button on the page (WCAG 2.2.2 Pause, Stop, Hide).
 */
export function HeroAurora({ paused = false }: { paused?: boolean }) {
  const reducedMotion = useReducedMotion();
  const still = reducedMotion || paused;
  return (
    // When still, the ribbon is drawn once as a still image.
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 6, 16], fov: 50 }}
      gl={{ antialias: true }}
      frameloop={still ? 'demand' : 'always'}
    >
      <HeroAuroraScene still={still} />
    </Canvas>
  );
}
