import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import { AdditiveBlending, Bone, BoxGeometry, Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { hurtFilter, type Battle } from '@/game/sim/battle';
import { useSceneryCover } from './scenery-cover';
import { SceneryCut } from './SceneryCut';
import solmaraModel from '@/assets/models/solmara-rigged.glb.asset.json';
import solmaraModelLight from '@/assets/models/solmara-rigged-low.glb.asset.json';
import { modelUrl, shadowMap } from '@/game/quality';
import { RenderGate, useModelDpr } from './render-gate';

const MODEL_URL = modelUrl(solmaraModel.url, solmaraModelLight.url);
import { BOW, createSolmaraPose, solmaraPose, SOLMARA_BONES, type SolmaraBone } from '@/game/solmara-pose';
import { createSolmara, solmaraShot, stepSolmara, stepSolmaraBattle, ARROW_LIFT, ARROW_STUCK, SOLMARA_HEIGHT, SOLMARA_HOME, SOLMARA_WALK, type Arrow, type SolmaraState } from '@/game/sim/solmara';

// Canvas box in map px; FEET is where the soles touch the map inside it. The box leaves room for the raised war bow and the nocked arrow.
// Dev check: ?solmara-zoom=4 draws her that many times larger, for close-up screenshots of her pose.
const ZOOM = import.meta.env.DEV && typeof window !== 'undefined' ? Number(new URLSearchParams(window.location.search).get('solmara-zoom')) || 1 : 1;
const SIZE = 190 * ZOOM, FEET = 140 * ZOOM, PPU = 25 * ZOOM, ELEVATION = 35 * Math.PI / 180;
// The rigged model is 1 unit tall with the ground at y = 0.
const SCALE = SOLMARA_HEIGHT * ZOOM / PPU;
// Each loosed arrow is painted on a small flat canvas of its own that travels with it over the map, so an arrow
// can cross the whole map without one map-sized canvas: the box's side in map px, its pixels per map px, and how many there are.
const ARROW_BOX = 320, ARROW_SHARP = 2, ARROW_POOL = 3;
/** The flying arrow's length and its trail's, in map px. */
const ARROW_LENGTH = 30, TRAIL = 120;

export type SolmaraDebug = { readonly state: SolmaraState; paused: boolean; sim: (seconds: number) => number };
declare global { interface Window { __solmara?: SolmaraDebug } }

// The war bow's limbs: each is a chain of segments so it bends along its whole length as she draws. `rest` is each
// segment's turn at brace height (the last one is the recurved tip), `bend` what a full draw adds.
const LIMB = { riser: .055, rest: [-.05, .12, .2, .26, .26, -.55], bend: [.02, .07, .1, .11, .08, 0] } as const;
const LIMB_SEGMENT = (() => {
  // The segment length that makes the braced limb reach the bow's half height.
  let angle = 0, rise = 0;
  for (const turn of LIMB.rest) { angle += turn; rise += Math.cos(angle); }
  return (BOW.half - LIMB.riser) / rise;
})();
/** Where a limb's tip is in the bow's own space (x down the shot, y along the upper limb) at draw weight `flex`. */
function limbTip(flex: number): { x: number; y: number } {
  let angle = 0, x = 0, y: number = LIMB.riser;
  LIMB.rest.forEach((turn, k) => { angle += turn + (LIMB.bend[k] ?? 0) * flex; x -= Math.sin(angle) * LIMB_SEGMENT; y += Math.cos(angle) * LIMB_SEGMENT; });
  return { x, y };
}

/** The phoenix war bow, its glowing string and the nocked arrow, built in the bow's own space: x down the shot, y along the upper limb, grip at the origin. */
function buildBow() {
  const group = new Group();
  const lacquer = new MeshStandardMaterial({ color: '#b3122b', roughness: .35, metalness: .2, emissive: '#4a0410' });
  const gold = new MeshStandardMaterial({ color: '#f2c14e', roughness: .25, metalness: .8, emissive: '#6b4300' });
  const ember = new MeshBasicMaterial({ color: '#ffb23d' });
  const cord = new MeshBasicMaterial({ color: '#ffe9b0' });
  const halo = (color: string, opacity: number) => new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false });
  const cordGlow = halo('#ffb347', .3), aura = halo('#ff9a3d', .45), gemGlow = halo('#ff7a2e', .5);
  // Riser: a gold grip with a burning gem and a pair of wing blades sweeping forward off it.
  const grip = new Mesh(new CylinderGeometry(.02, .02, LIMB.riser * 2.1, 8), gold); grip.castShadow = true;
  const gem = new Mesh(new SphereGeometry(.02, 10, 8), ember); gem.position.x = .022;
  const gemHalo = new Mesh(new SphereGeometry(.045, 10, 8), gemGlow); gemHalo.position.x = .022;
  group.add(grip, gem, gemHalo);
  for (const side of [1, -1]) {
    const wing = new Mesh(new ConeGeometry(.02, .11, 4), gold);
    wing.scale.z = .35; wing.position.set(.04, side * .075, 0); wing.rotation.z = -side * 1.05;
    group.add(wing);
  }
  // Limbs: lacquered blades edged with gold, tapering to a horn tip. The lower one is the upper one mirrored.
  const joints: Group[] = [];
  for (const side of [1, -1]) {
    const limb = new Group(); limb.scale.y = side; limb.position.y = 0; group.add(limb);
    let parent: Group = new Group(); parent.position.y = LIMB.riser; limb.add(parent);
    LIMB.rest.forEach((_, k) => {
      const taper = 1 - .5 * k / (LIMB.rest.length - 1), thick = .026 * taper, wide = .042 * taper;
      const blade = new Mesh(new BoxGeometry(thick, LIMB_SEGMENT * 1.12, wide), lacquer); blade.position.y = LIMB_SEGMENT / 2; blade.castShadow = true;
      const edge = new Mesh(new BoxGeometry(thick * .4, LIMB_SEGMENT * 1.12, wide * 1.2), gold); edge.position.set(thick / 2, LIMB_SEGMENT / 2, 0);
      parent.add(blade, edge);
      joints.push(parent);
      const next = new Group(); next.position.y = LIMB_SEGMENT; parent.add(next); parent = next;
    });
    const horn = new Mesh(new ConeGeometry(.012, .04, 6), gold); horn.position.y = .012; parent.add(horn);
  }
  // String: a bright cord inside a soft glow, run from each tip to the nock.
  const strand = (radius: number, material: MeshBasicMaterial) => { const m = new Mesh(new CylinderGeometry(radius, radius, 1, 5), material); group.add(m); return m; };
  const strings = [[strand(.0045, cord), strand(.012, cordGlow)], [strand(.0045, cord), strand(.012, cordGlow)]] as const;
  // Arrow: a pale shaft with a burning gold broadhead and three crimson vanes; it forms on the string as she nocks.
  const arrow = new Group(); group.add(arrow);
  const length = .5;
  const shaft = new Mesh(new CylinderGeometry(.0065, .0065, length, 6), new MeshBasicMaterial({ color: '#fff3d0' })); shaft.rotation.z = -Math.PI / 2; shaft.position.x = length / 2;
  const point = new Mesh(new ConeGeometry(.022, .085, 6), ember); point.rotation.z = -Math.PI / 2; point.position.x = length + .03;
  const spark = new Mesh(new SphereGeometry(.05, 10, 8), aura); spark.position.x = length + .03;
  arrow.add(shaft, point, spark);
  const vane = new MeshStandardMaterial({ color: '#e0132f', roughness: .5, emissive: '#7a0518' });
  for (let k = 0; k < 3; k++) {
    const holder = new Group(); holder.rotation.x = k * Math.PI * 2 / 3; holder.position.x = .05;
    const fin = new Mesh(new BoxGeometry(.08, .03, .004), vane); fin.position.y = .018; holder.add(fin); arrow.add(holder);
  }
  const hot = new Color('#ffffff'), cool = new Color('#ffe9b0');
  const tip = new Vector3(), nock = new Vector3(), up = new Vector3(0, 1, 0), dir = new Vector3();
  /** Bends the limbs to the draw, runs the string through the nock, shows the arrow on it and stokes the glow. */
  const set = (string: number, flex: number, shown: number, time: number) => {
    joints.forEach((joint, n) => { const k = n % LIMB.rest.length; joint.rotation.z = (LIMB.rest[k] ?? 0) + (LIMB.bend[k] ?? 0) * flex; });
    const end = limbTip(flex);
    nock.set(-string, 0, 0);
    strings.forEach((pair, k) => {
      tip.set(end.x, k ? -end.y : end.y, 0);
      dir.subVectors(nock, tip); const far = dir.length(); dir.normalize();
      for (const mesh of pair) { mesh.position.copy(tip).addScaledVector(dir, far / 2); mesh.quaternion.setFromUnitVectors(up, dir); mesh.scale.set(1, far, 1); }
    });
    // The harder she draws, the hotter the string, the gem and the arrowhead burn; at rest they smoulder.
    const pulse = .5 + .5 * Math.sin(time * 9), heat = Math.max(flex, .15 + .1 * Math.sin(time * 2.3));
    cord.color.copy(cool).lerp(hot, flex);
    cordGlow.opacity = .15 + .55 * heat;
    gemGlow.opacity = .3 + .5 * heat; gemHalo.scale.setScalar(.8 + .5 * heat + .15 * pulse * flex);
    gold.emissiveIntensity = 1 + 1.6 * flex;
    arrow.visible = shown > .02; arrow.position.copy(nock); arrow.scale.setScalar(Math.max(.001, shown));
    aura.opacity = .3 + .45 * flex; spark.scale.setScalar(.7 + .6 * flex + .2 * pulse);
  };
  return { group, set };
}

/** Paints one loosed arrow into its own travelling box: flying level and straight with a trail of fire, or stuck quivering in what it struck. */
function drawArrow(ctx: CanvasRenderingContext2D, a: Arrow, n: number) {
  const tipX = a.x, tipY = a.y - ARROW_LIFT, far = Math.hypot(a.dx, a.dy) || 1, dx = a.dx / far, dy = a.dy / far;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ARROW_BOX * ARROW_SHARP, ARROW_BOX * ARROW_SHARP);
  ctx.setTransform(ARROW_SHARP, 0, 0, ARROW_SHARP, (ARROW_BOX / 2 - tipX) * ARROW_SHARP, (ARROW_BOX / 2 - tipY) * ARROW_SHARP);
  const flying = a.stuck < 0, struck = Math.max(0, a.stuck);
  ctx.lineCap = 'round';
  // Trail of fire along the straight line already flown, thinning and cooling from gold to crimson.
  const fade = flying ? 1 : 1 - struck / .3, behind = Math.min(TRAIL, a.flown * far);
  if (fade > 0 && behind > 2) {
    ctx.globalCompositeOperation = 'lighter';
    const parts = 20;
    for (let k = 0; k < parts; k++) {
      const s = 1 - k / parts, from = behind * k / parts, to = behind * (k + 1) / parts;
      ctx.strokeStyle = `rgba(255, ${Math.round(60 + 160 * s)}, ${Math.round(30 + 70 * s)}, ${.6 * s * fade})`;
      ctx.lineWidth = 1 + 4.5 * s;
      ctx.beginPath(); ctx.moveTo(tipX - dx * from, tipY - dy * from); ctx.lineTo(tipX - dx * to, tipY - dy * to); ctx.stroke();
      // Sparks shed from the trail drift off it and fall.
      if (k % 2 === 1) {
        const seed = Math.sin((n + 1) * 91.7 + Math.floor((a.flown * far - from) / 9) * 12.9898) * 43758.5453, r = seed - Math.floor(seed), old = from / TRAIL;
        ctx.fillStyle = `rgba(255, 214, 130, ${.85 * s * fade})`;
        ctx.beginPath(); ctx.arc(tipX - dx * from - dy * (r - .5) * 14 * old, tipY - dy * from + dx * (r - .5) * 14 * old + 16 * old * old, .6 + 1.3 * s, 0, 7); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // The arrow itself: flying whole; stuck, its point is buried and the shaft quivers to rest, then it fades.
  const quiver = flying ? 0 : .2 * Math.exp(-struck * 6) * Math.sin(struck * 46);
  const cos = Math.cos(quiver), sin = Math.sin(quiver), ax = dx * cos - dy * sin, ay = dx * sin + dy * cos;
  const length = Math.min(flying ? ARROW_LENGTH : ARROW_LENGTH * .72, Math.max(4, a.flown * far + 8)), tailX = tipX - ax * length, tailY = tipY - ay * length;
  ctx.globalAlpha = flying ? 1 : 1 - Math.max(0, (struck - (ARROW_STUCK - .5)) / .5);
  ctx.strokeStyle = '#3a1608'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(tipX, tipY); ctx.stroke();
  ctx.strokeStyle = '#fff0c4'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(tipX, tipY); ctx.stroke();
  // Crimson vanes at the tail.
  ctx.strokeStyle = '#e0132f'; ctx.lineWidth = 2;
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(tailX + ax * 7, tailY + ay * 7); ctx.lineTo(tailX - ay * 3.2 * side, tailY + ax * 3.2 * side); ctx.stroke(); }
  if (flying) {
    // Gold broadhead inside its own fire.
    ctx.fillStyle = '#ffd35a'; ctx.strokeStyle = '#7a3a06'; ctx.lineWidth = .6;
    ctx.beginPath(); ctx.moveTo(tipX + ax * 5, tipY + ay * 5); ctx.lineTo(tipX - ay * 3.4 - ax * 2, tipY + ax * 3.4 - ay * 2); ctx.lineTo(tipX + ay * 3.4 - ax * 2, tipY - ax * 3.4 - ay * 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 13);
    glow.addColorStop(0, 'rgba(255, 232, 160, .9)'); glow.addColorStop(1, 'rgba(255, 90, 40, 0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(tipX, tipY, 13, 0, 7); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  } else if (struck < .7) {
    // Where it strikes: a flash, a spreading ring and sparks thrown back off the hit.
    const t = struck / .7;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255, 190, 110, ${.85 * (1 - t)})`; ctx.lineWidth = 2.6 * (1 - t) + .4;
    ctx.beginPath(); ctx.arc(tipX, tipY, 4 + 22 * t, 0, 7); ctx.stroke();
    const flash = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 18);
    flash.addColorStop(0, `rgba(255, 238, 185, ${.95 * (1 - t) ** 2})`); flash.addColorStop(1, 'rgba(255, 80, 30, 0)');
    ctx.fillStyle = flash; ctx.beginPath(); ctx.arc(tipX, tipY, 18, 0, 7); ctx.fill();
    for (let k = 0; k < 14; k++) {
      const angle = Math.atan2(-dy, -dx) + (k / 13 - .5) * 2.6 + .3 * Math.sin(n + k), out = (12 + 12 * ((k * 7) % 5) / 4) * t;
      ctx.fillStyle = `rgba(255, ${170 + (k % 3) * 30}, 90, ${1 - t})`;
      ctx.beginPath(); ctx.arc(tipX + Math.cos(angle) * out, tipY + Math.sin(angle) * out + 22 * t * t, 1.5 * (1 - t) + .4, 0, 7); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
}

function Model({ wrapper, layer, battle }: { wrapper: RefObject<HTMLDivElement | null>; layer: RefObject<HTMLDivElement | null>; battle: RefObject<Battle> }) {
  const root = useRef<Group>(null);
  const { scene } = useGLTF(MODEL_URL);
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const state = useMemo(createSolmara, []);
  const pose = useMemo(createSolmaraPose, []);
  const bow = useMemo(buildBow, []);
  const bones = useMemo(() => {
    const found = new Map<SolmaraBone, Bone>();
    for (const name of SOLMARA_BONES) { const bone = model.getObjectByName(name); if (bone instanceof Bone) found.set(name, bone); }
    return found;
  }, [model]);
  const hipsRest = useMemo(() => bones.get('Hips')?.position.clone() ?? new Vector3(), [bones]);
  const motion = useRef({ blend: 0, time: 0, yaw: state.yaw, painted: 0 });
  const paused = useRef(false);
  const turn = useMemo(() => new Quaternion(), []);

  useLayoutEffect(() => {
    // The bones carry the bow arm, hair and cape outside the mesh's own bounds, so it is never culled.
    model.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.frustumCulled = false; } });
  }, [model]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__solmara = {
      state,
      get paused() { return paused.current; }, set paused(v) { paused.current = v; },
      sim: seconds => { let loosed = 0; for (let t = 0; t < Math.min(seconds, 300) - 1e-9; t += 1 / 60) if (stepSolmara(state, 1 / 60)) loosed++; return loosed; },
    };
    return () => { delete window.__solmara; };
  }, [state]);

  const cover = useSceneryCover(wrapper, SIZE, FEET);
  useFrame((_, delta) => {
    const group = root.current, element = wrapper.current;
    if (!group || !element) return;
    const dt = Math.min(delta, .05), m = motion.current;
    if (!paused.current) stepSolmaraBattle(state, battle.current, delta);
    m.time += dt;
    m.blend += (Math.min(1, state.speed / (SOLMARA_WALK * .6)) - m.blend) * (1 - Math.exp(-8 * dt));
    const turning = dt > 0 ? Math.atan2(Math.sin(state.yaw - m.yaw), Math.cos(state.yaw - m.yaw)) / dt : 0;
    m.yaw = state.yaw;
    const shot = solmaraShot(state.mode === 'shoot' ? state.shot : 0);
    solmaraPose({ gait: state.gait, walk: m.blend, time: m.time, turning, ...shot }, dt, pose);
    for (const [name, bone] of bones) { const q = pose.local[name]; bone.quaternion.set(q[0], q[1], q[2], q[3]); }
    bones.get('Hips')?.position.set(hipsRest.x + pose.hips[0], hipsRest.y + pose.hips[1], hipsRest.z + pose.hips[2]);
    bow.group.position.set(pose.bow.at[0], pose.bow.at[1], pose.bow.at[2]);
    bow.group.quaternion.copy(turn.set(pose.bow.turn[0], pose.bow.turn[1], pose.bow.turn[2], pose.bow.turn[3]));
    bow.set(pose.bow.string, pose.bow.flex, shot.nock, m.time);
    group.rotation.y = state.yaw;
    cover(state.x, state.y);
    element.style.transform = `translate3d(${state.x - SIZE / 2}px, ${state.y - FEET}px, 0)`;
    element.style.zIndex = String(Math.round(state.y));
    element.dataset['sceneReady'] = '1';
    element.dataset['mode'] = state.mode;
    element.style.filter = hurtFilter(battle.current.fighters.solmara);
    element.dataset['shots'] = String(state.shots);
    // Each arrow's box follows it and is repainted while the arrow is out; a box left over is hidden.
    const boxes = layer.current?.children, out = Math.min(state.arrows.length, ARROW_POOL);
    if (boxes && (out || m.painted)) {
      for (let k = 0; k < Math.max(out, m.painted); k++) {
        const box = boxes[k], arrow = state.arrows[k];
        if (!(box instanceof HTMLCanvasElement)) continue;
        if (!arrow || k >= out) { box.style.display = 'none'; continue; }
        const ctx = box.getContext('2d');
        if (!ctx) continue;
        drawArrow(ctx, arrow, state.shots + k);
        box.style.display = 'block';
        box.style.transform = `translate3d(${arrow.x - ARROW_BOX / 2}px, ${arrow.y - ARROW_LIFT - ARROW_BOX / 2}px, 0)`;
      }
      m.painted = out;
      if (layer.current) layer.current.dataset['arrows'] = String(state.arrows.length);
    }
  });

  return (
    <group ref={root} scale={SCALE}>
      <primitive object={model} />
      <primitive object={bow.group} />
    </group>
  );
}

useGLTF.preload(MODEL_URL);

/** The owner's Solmara (The Crimson Radiance): she marches the lawn with her hair and cape following, and at each stop draws her war bow and looses a burning arrow that flies dead straight. */
export function SolmaraFigure({ battle }: { battle: RefObject<Battle> }) {
  const wrapper = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null);
  const half = SIZE / 2 / PPU;
  const dpr = useModelDpr();
  return (
    <>
      <div ref={wrapper} className="player-character" aria-label="Solmara, the Crimson Radiance" data-testid="solmara-figure"
        style={{ width: SIZE, height: SIZE, zIndex: SOLMARA_HOME.y, transform: `translate3d(${SOLMARA_HOME.x - SIZE / 2}px, ${SOLMARA_HOME.y - FEET}px, 0)` }}>
        <Canvas style={{ pointerEvents: 'none' }} resize={{ offsetSize: true }} orthographic dpr={dpr} shadows
          camera={{ position: [0, Math.sin(ELEVATION) * 10, Math.cos(ELEVATION) * 10], left: -half, right: half, top: FEET / PPU, bottom: (FEET - SIZE) / PPU, near: .1, far: 50 }}
          gl={{ alpha: true, antialias: true }} onCreated={s => { s.gl.setClearColor(0, 0); s.camera.lookAt(0, 0, 0); }}>
          <SceneryCut wrapper={wrapper} size={SIZE} />
          <RenderGate wrapper={wrapper} />
        <ambientLight intensity={.6} />
          <hemisphereLight args={['#fff7df', '#536b45', 1.6]} />
          <directionalLight position={[-3, 7, 5]} intensity={2.4} color="#fff1cf" castShadow shadow-mapSize={shadowMap(512)} shadow-bias={-.0005}
            shadow-camera-left={-5} shadow-camera-right={5} shadow-camera-top={6} shadow-camera-bottom={-5} />
          <Environment resolution={64}>
            <Lightformer intensity={1.5} position={[0, 5, 0]} scale={[8, 8, 1]} />
            <Lightformer intensity={.7} color="#a9d7ee" position={[-4, 2, 2]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
          </Environment>
          <mesh rotation-x={-Math.PI / 2} position={[0, -.01, 0]} receiveShadow><planeGeometry args={[10, 10]} /><shadowMaterial transparent opacity={.3} /></mesh>
          <Suspense fallback={null}><Model wrapper={wrapper} layer={layer} battle={battle} /></Suspense>
        </Canvas>
      </div>
      <div ref={layer} data-testid="solmara-arrows" aria-hidden className="pointer-events-none absolute top-0 left-0" style={{ zIndex: 5000 }}>
        {Array.from({ length: ARROW_POOL }, (_, k) => (
          <canvas key={k} width={ARROW_BOX * ARROW_SHARP} height={ARROW_BOX * ARROW_SHARP} className="absolute top-0 left-0"
            style={{ width: ARROW_BOX, height: ARROW_BOX, display: 'none' }} />
        ))}
      </div>
    </>
  );
}
