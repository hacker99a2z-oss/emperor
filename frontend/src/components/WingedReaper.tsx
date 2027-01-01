import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import { AnimationMixer, Group, Mesh } from 'three';
import { SkeletonUtils } from 'three-stdlib';
import reaperModel from '@/assets/models/winged-reaper.glb.asset.json';
import reaperModelLight from '@/assets/models/winged-reaper-low.glb.asset.json';
import { modelUrl, shadowMap } from '@/game/quality';
import { RenderGate, useModelDpr } from './render-gate';

const MODEL_URL = modelUrl(reaperModel.url, reaperModelLight.url);
import { reaperPose } from '@/game/reaper-pose';
import { hurtFilter, type Battle } from '@/game/sim/battle';
import { createReaper, reaperLunge, stepReaper, stepReaperBattle, REAPER_HOME, REAPER_UNIT, REAPER_YAW, type ReaperState } from '@/game/sim/reaper';
import { buildReaperRig } from './reaper-rig';

// Canvas box in map px; FEET is where its spot on the ground sits inside it. The box leaves room for the leap
// and for the scythe at full reach. Seen from the same low third-person angle as the other models.
const SIZE = 260, FEET = 195, PPU = 25, ELEVATION = 35 * Math.PI / 180;
const SCALE = REAPER_UNIT / PPU;

export type ReaperDebug = {
  readonly state: ReaperState;
  /** True stops the reaper's own stepping so a test can move it on with sim(). */
  paused: boolean;
  sim: (seconds: number) => number;
};
declare global { interface Window { __reaper?: ReaperDebug } }

function ReaperModel({ wrapper, battle }: { wrapper: RefObject<HTMLDivElement | null>; battle: RefObject<Battle> }) {
  const { scene, animations } = useGLTF(MODEL_URL);
  const state = useMemo(createReaper, []);
  // The rig measures the skeleton inside this holder, so it is built before React places it.
  const made = useMemo(() => {
    const holder = new Group(), model = SkeletonUtils.clone(scene);
    holder.add(model); holder.scale.setScalar(SCALE); holder.rotation.y = REAPER_YAW;
    // The bones carry the wings far outside the mesh's own bounds, so it is never culled.
    model.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.frustumCulled = false; } });
    return { holder, model, rig: buildReaperRig(model), mixer: new AnimationMixer(model) };
  }, [scene]);
  const time = useRef(0), paused = useRef(false);

  // The file's one clip, the owner's Idle, loops under every pose.
  useLayoutEffect(() => {
    const clip = animations[0];
    if (clip) made.mixer.clipAction(clip).play();
    return () => { made.mixer.stopAllAction(); };
  }, [made, animations]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__reaper = {
      state,
      get paused() { return paused.current; }, set paused(v) { paused.current = v; },
      sim: seconds => { let hits = 0; for (let t = 0; t < Math.min(seconds, 300) - 1e-9; t += 1 / 60) { time.current += 1 / 60; if (stepReaper(state, 1 / 60)) hits++; } return hits; },
    };
    return () => { delete window.__reaper; };
  }, [state]);

  useFrame((_, delta) => {
    const element = wrapper.current;
    if (!element) return;
    const dt = Math.min(delta, .05);
    if (!paused.current) { stepReaperBattle(state, battle.current, dt); time.current += dt; }
    // In a fight it turns on its opponent, the short way round; otherwise it keeps its everyday facing.
    const want = state.face ?? REAPER_YAW, yaw = made.holder.rotation.y;
    made.holder.rotation.y += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * (1 - Math.exp(-6 * dt));
    made.rig.restore();
    made.mixer.update(dt);
    const pose = reaperPose(state, time.current);
    made.rig.bend(pose);
    // Leaping in a fight, it carries itself at its opponent. A blow on it shows as a flash; beaten and off the map it is not drawn.
    const fighter = battle.current.fighters.reaper;
    const leap = state.face !== null && state.mode === 'attack' && (state.attack === 'leapUp' || state.attack === 'leapDown') ? reaperLunge(state.timer) : 0;
    element.style.filter = hurtFilter(fighter);
    element.style.visibility = fighter.state === 'gone' ? 'hidden' : '';
    element.style.transform = `translate3d(${state.x - SIZE / 2 + state.lunge.x * leap}px, ${state.y - FEET + state.lunge.y * leap}px, 0)`;
    element.style.zIndex = String(Math.round(state.y));
    element.dataset['sceneReady'] = '1';
    element.dataset['mode'] = state.mode === 'walk' ? state.walk : state.mode === 'attack' ? state.attack : state.mode;
    // How far the left hand is off the shaft while both hands hold it, for the checks.
    if (import.meta.env.DEV) element.dataset['gripGap'] = pose.scythe.left === 1 ? made.rig.gripGap().toFixed(3) : '';
  });

  return <primitive object={made.holder} />;
}

useGLTF.preload(MODEL_URL);

/** The battleground's second enemy, supplied by the owner: a horned reaper with bone wings and a scythe. It walks on the spear-tipped rods at its waist and attacks with the scythe, the wing bones and a leap. */
export function WingedReaper({ battle }: { battle: RefObject<Battle> }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const half = SIZE / 2 / PPU;
  const dpr = useModelDpr();
  return (
    <div ref={wrapper} className="player-character" aria-label="Horned reaper with bone wings and a scythe" data-testid="winged-reaper"
      style={{ width: SIZE, height: SIZE, zIndex: REAPER_HOME.y, transform: `translate3d(${REAPER_HOME.x - SIZE / 2}px, ${REAPER_HOME.y - FEET}px, 0)` }}>
      <Canvas style={{ pointerEvents: 'none' }} resize={{ offsetSize: true }} orthographic dpr={dpr} shadows
        camera={{ position: [0, Math.sin(ELEVATION) * 10, Math.cos(ELEVATION) * 10], left: -half, right: half, top: FEET / PPU, bottom: (FEET - SIZE) / PPU, near: .1, far: 50 }}
        gl={{ alpha: true, antialias: true }} onCreated={s => { s.gl.setClearColor(0, 0); s.camera.lookAt(0, 0, 0); }}>
        <RenderGate wrapper={wrapper} />
        <ambientLight intensity={.6} />
        <hemisphereLight args={['#fff7df', '#536b45', 1.6]} />
        <directionalLight position={[-3, 9, 5]} intensity={2.4} color="#fff1cf" castShadow shadow-mapSize={shadowMap(1024)} shadow-bias={-.0005}
          shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={9} shadow-camera-bottom={-6} />
        <Environment resolution={64}>
          <Lightformer intensity={1.5} position={[0, 5, 0]} scale={[8, 8, 1]} />
          <Lightformer intensity={.7} color="#a9d7ee" position={[-4, 2, 2]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
        </Environment>
        <mesh rotation-x={-Math.PI / 2} position={[0, -.005, 0]} receiveShadow><planeGeometry args={[12, 12]} /><shadowMaterial transparent opacity={.3} /></mesh>
        <Suspense fallback={null}><ReaperModel wrapper={wrapper} battle={battle} /></Suspense>
      </Canvas>
    </div>
  );
}
