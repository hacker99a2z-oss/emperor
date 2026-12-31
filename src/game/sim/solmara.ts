import { WORLD, WORLD_ORIGIN } from '../map-size';
import { arrowStops } from './arrow-block';
import { VIEW_ELEVATION } from './player';
import { createRoam, heldUp, mayStep, planLeg, roamTarget, runTo, type Roam } from './roam';
import { crowd, groundDistance, orderFor, report, strike, type Battle } from './battle';

// Solmara the archer, in native map pixels. She strolls from spot to spot on the lawn and, at each stop,
// turns side-on, draws her war bow and looses one arrow. The arrow flies level and dead straight: it strikes the
// first tall scenery in its way, and with nothing in its way it flies on out of the map.
export const SOLMARA_HOME = { x: 710, y: 650 };
export const SOLMARA_ROAM = 110;
export const SOLMARA_BODY = 9;
/** Map pixels to one model unit: she is one unit tall. */
export const SOLMARA_HEIGHT = 70;
/** Ground covered by one full walk cycle (two steps) in model units; the pose plants the feet to this. */
export const SOLMARA_STRIDE_UNITS = .6;
const STRIDE = SOLMARA_STRIDE_UNITS * SOLMARA_HEIGHT;
export const SOLMARA_WALK = 32;
const ACCEL = 60, TURN = 5;
/** Seconds she stands before turning to shoot, and after lowering the bow. */
export const SOLMARA_PAUSE = .8;
export const SOLMARA_REST = 1;
/** The shot, in seconds from its start: bow up and arrow nocked, string at the cheek, held and loosed, bow lowered. */
export const SHOT = { nocked: 1, drawn: 2.1, loose: 2.9, lowered: 4.3 } as const;
/** Her stance: the body is turned this far from the line of the shot, bow arm leading. */
export const SOLMARA_STANCE = 1.2;
/** The height of the shot in model units: the bow hand, the nocked arrow and the flying arrow are all level at it. */
export const SHOT_HEIGHT_UNITS = .85;
/** How far ahead of her feet, in model units, the arrow's point is as it leaves the string. */
const SHOT_REACH_UNITS = .5;
/** Arrow speed over the ground in map px a second. */
export const ARROW_SPEED = 430;
/** How far above its ground spot the arrow is drawn in the picture, in map px: its height seen from the map's camera. */
export const ARROW_LIFT = Math.round(SHOT_HEIGHT_UNITS * SOLMARA_HEIGHT * Math.cos(VIEW_ELEVATION));
/** Seconds an arrow stays stuck in what it struck. */
export const ARROW_STUCK = 2.4;
/** She shoots along lines with at least this much clear flight, in map px, when one can be found. */
export const SHOT_CLEAR = 130;
/** The arrow is moved in steps no longer than this, so it cannot skip over what it should strike. */
const ARROW_STEP = 5;
/** Past the map's edge by this much, an arrow is gone. */
const ARROW_GONE = 40;

export type Arrow = {
  /** The ground spot under its point, in map px. */
  x: number; y: number;
  /** Its unchanging line over the map, per px flown: the map is seen at a slant, so a step up the picture is shorter. */
  dx: number; dy: number;
  /** Map px flown so far. */
  flown: number;
  /** Seconds since it struck something, or -1 while it flies. */
  stuck: number;
  /** In a battle: map px to fly to its mark, and whether it got there. */
  reach?: number; hit?: boolean;
};
export type SolmaraMode = 'patrol' | 'pause' | 'shoot' | 'rest';
export type SolmaraState = {
  x: number; y: number; yaw: number; speed: number;
  mode: SolmaraMode; timer: number;
  /** Walk cycle angle, advanced by ground walked. */
  gait: number;
  /** Seconds into the current shot. */
  shot: number;
  /** A spot on the ground along the line of the current shot, in map px. */
  aim: { x: number; y: number };
  arrows: Arrow[]; shots: number; roam: Roam;
};

const FLAT = Math.sin(VIEW_ELEVATION);
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export function createSolmara(): SolmaraState {
  const roam = createRoam(SOLMARA_HOME, SOLMARA_ROAM, SOLMARA_BODY, 91);
  return { ...roam.home, yaw: .4, speed: 0, mode: 'pause', timer: SOLMARA_PAUSE, gait: 0, shot: 0, aim: { x: roam.home.x + 150, y: roam.home.y }, arrows: [], shots: 0, roam };
}

/** The shot as weights: `aim` raises the bow, `draw` pulls the string back, `pull` keeps the string hand back after the release, `nock` shows the arrow on the string, `kick` is the bow's recoil. */
export function solmaraShot(t: number): { aim: number; draw: number; pull: number; nock: number; kick: number } {
  if (t <= 0 || t >= SHOT.lowered) return { aim: 0, draw: 0, pull: 0, nock: 0, kick: 0 };
  const loosed = t >= SHOT.loose, since = t - SHOT.loose;
  return {
    aim: loosed ? 1 - smooth((since - .45) / (SHOT.lowered - SHOT.loose - .45)) : smooth(t / SHOT.nocked),
    draw: loosed ? 0 : smooth((t - SHOT.nocked) / (SHOT.drawn - SHOT.nocked)),
    pull: loosed ? 1 : smooth((t - SHOT.nocked) / (SHOT.drawn - SHOT.nocked)),
    nock: loosed ? 0 : smooth((t - SHOT.nocked * .55) / (SHOT.nocked * .45)),
    kick: loosed ? Math.exp(-since * 7) : 0,
  };
}

/** True when a point drawn at picture spot (x, y) is past the edge of the map. */
function offMap(x: number, y: number): boolean {
  return x < -WORLD_ORIGIN.x - ARROW_GONE || x > WORLD.width - WORLD_ORIGIN.x + ARROW_GONE || y < -WORLD_ORIGIN.y - ARROW_GONE || y > WORLD.height - WORLD_ORIGIN.y + ARROW_GONE;
}

/** Flies one arrow on by `dt` seconds along its line. Returns false once it is gone: off the map, or stuck long enough. */
export function stepArrow(a: Arrow, dt: number): boolean {
  if (a.stuck >= 0) { a.stuck += dt; return a.stuck < ARROW_STUCK; }
  for (let left = ARROW_SPEED * dt; left > 0; left -= ARROW_STEP) {
    const step = Math.min(ARROW_STEP, left);
    a.x += a.dx * step; a.y += a.dy * step; a.flown += step;
    if (a.reach !== undefined && a.flown >= a.reach) { a.hit = true; return false; }
    if (arrowStops(a.x, a.y - ARROW_LIFT)) { a.stuck = 0; return true; }
    if (offMap(a.x, a.y - ARROW_LIFT)) return false;
  }
  return true;
}

/** Map px an arrow loosed from ground spot (x, y) along (dx, dy) flies before it strikes something, up to `most`. */
export function clearFlight(x: number, y: number, dx: number, dy: number, most: number): number {
  for (let far = ARROW_STEP; far < most; far += ARROW_STEP) if (arrowStops(x + dx * far, y + dy * far - ARROW_LIFT)) return far;
  return most;
}

function random(s: SolmaraState): number {
  let t = (s.roam.seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The line of a shot at `angle` (0 is down the picture), per map px flown. */
const shotLine = (angle: number) => ({ dx: Math.sin(angle), dy: Math.cos(angle) * FLAT });
/** Where the arrow's point is as it leaves the string, on the ground. */
const shotStart = (s: { x: number; y: number }, line: { dx: number; dy: number }) => ({ x: s.x + line.dx * SHOT_REACH_UNITS * SOLMARA_HEIGHT, y: s.y + line.dy * SHOT_REACH_UNITS * SOLMARA_HEIGHT });

/** Picks the line of the next shot: across the picture, where both her arms and the bow show, and with clear flight ahead when there is any. */
function pickAim(s: SolmaraState) {
  let best = 0, bestAngle = Math.PI / 2;
  for (let n = 0; n < 12; n++) {
    const angle = (random(s) < .5 ? 1 : -1) * (Math.PI / 2 + (random(s) - .5) * 1.5);
    const line = shotLine(angle), from = shotStart(s, line), clear = clearFlight(from.x, from.y, line.dx, line.dy, SHOT_CLEAR);
    if (clear > best) { best = clear; bestAngle = angle; }
    if (clear >= SHOT_CLEAR) break;
  }
  const line = shotLine(bestAngle);
  s.aim = { x: s.x + line.dx * 150, y: s.y + line.dy * 150 };
}

function turn(s: SolmaraState, want: number, dt: number): number {
  const diff = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw));
  s.yaw += diff * (1 - Math.exp(-TURN * dt));
  return Math.abs(diff);
}

/** The way she faces to shoot at her aim: side-on, bow arm toward it. */
export const stanceYaw = (s: SolmaraState) => Math.atan2(s.aim.x - s.x, (s.aim.y - s.y) / FLAT) - SOLMARA_STANCE;

/** Advances Solmara and her arrows. Returns true on the single step in which an arrow is loosed. */
export function stepSolmara(s: SolmaraState, delta: number): boolean {
  const dt = Math.min(Math.max(delta, 0), .05);
  s.arrows = s.arrows.filter(a => stepArrow(a, dt));
  if (s.mode === 'shoot') {
    const before = s.shot;
    s.shot += dt; s.speed = 0;
    turn(s, stanceYaw(s), dt);
    const loosed = before < SHOT.loose && s.shot >= SHOT.loose;
    if (loosed) {
      s.shots += 1;
      // It leaves along the line she holds, from the bow, and never bends from it.
      const far = Math.hypot(s.aim.x - s.x, (s.aim.y - s.y) / FLAT), line = { dx: (s.aim.x - s.x) / far, dy: (s.aim.y - s.y) / far };
      s.arrows.push({ ...shotStart(s, line), ...line, flown: 0, stuck: -1 });
    }
    if (s.shot >= SHOT.lowered) { s.shot = 0; s.mode = 'rest'; s.timer = SOLMARA_REST; }
    return loosed;
  }
  if (s.mode === 'pause' || s.mode === 'rest') {
    s.speed = Math.max(0, s.speed - ACCEL * 2 * dt);
    s.timer -= dt;
    if (s.mode === 'pause') {
      const off = turn(s, stanceYaw(s), dt);
      if (s.timer <= 0 && off < .15) { s.mode = 'shoot'; s.shot = 0; }
    } else if (s.timer <= 0) { s.mode = 'patrol'; planLeg(s.roam, s); }
    return false;
  }
  const arrive = () => { s.roam.path = []; s.mode = 'pause'; s.timer = SOLMARA_PAUSE; pickAim(s); };
  const target = roamTarget(s.roam, s, 4);
  if (!target) { arrive(); return false; }
  const last = s.roam.path.length <= 1;
  const dx = target.x - s.x, dz = (target.y - s.y) / FLAT, far = Math.hypot(dx, dz);
  if (far < .5) { arrive(); return false; }
  const off = turn(s, Math.atan2(dx, dz), dt);
  const want = SOLMARA_WALK * Math.max(0, Math.cos(Math.min(off * 1.6, Math.PI / 2))) * (last ? Math.min(1, .25 + far / 12) : 1);
  s.speed += Math.min(Math.max(want - s.speed, -ACCEL * 2 * dt), ACCEL * dt);
  const step = Math.min(far, s.speed * dt);
  const x = s.x + dx / far * step, y = s.y + dz / far * step * FLAT;
  if (step > 0 && !mayStep(s.roam, x, y)) { s.speed = 0; heldUp(s.roam, s, dt); return false; }
  s.x = x; s.y = y; s.roam.held = 0;
  s.gait += step / STRIDE * Math.PI * 2;
  return false;
}

/** How fast she walks to a battle, in map pixels a second: a brisk walk, not a run. */
export const SOLMARA_RUN = 46;

/** Advances Solmara under the battle's orders: she runs to bowshot of her opponent and shoots it until one of them is beaten, then goes home. Returns true when an arrow strikes. */
export function stepSolmaraBattle(s: SolmaraState, b: Battle, delta: number): boolean {
  const f = b.fighters.solmara, order = orderFor(b, 'solmara'), dt = Math.min(Math.max(delta, 0), .05);
  const aimed = s.arrows.filter(a => a.reach !== undefined);
  if (order.kind !== 'fight' && order.kind !== 'home') stepSolmara(s, delta);
  else if (order.kind === 'fight' && s.mode !== 'patrol') {
    if (s.mode === 'pause' || (s.mode === 'shoot' && s.shot < SHOT.loose)) s.aim = { ...order.foe };
    if (s.mode === 'rest') s.timer = Math.min(s.timer, .3);
    if (stepSolmara(s, delta)) { const a = s.arrows[s.arrows.length - 1]; if (a) a.reach = groundDistance(a, order.foe); }
  } else {
    s.arrows = s.arrows.filter(a => stepArrow(a, dt));
    s.mode = 'patrol'; s.shot = 0;
    if (order.kind === 'fight') {
      if (runTo(s, order.stand, SOLMARA_RUN, STRIDE, dt, 40, crowd(b, 'solmara'))) { f.ready = true; s.mode = 'pause'; s.timer = 0; s.aim = { ...order.foe }; s.roam.path = []; }
    } else if (runTo(s, s.roam.home, SOLMARA_RUN * .8, STRIDE, dt, 3, crowd(b, 'solmara'))) { f.home = true; s.mode = 'rest'; s.timer = SOLMARA_REST; s.roam.path = []; }
  }
  let hit = false;
  for (const a of aimed) if (a.hit && strike(b, 'solmara', a)) hit = true;
  report(f, s.x, s.y);
  return hit;
}
