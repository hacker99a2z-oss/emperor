import { VIEW_ELEVATION } from './player';
import { createRoam, heldUp, mayStep, planLeg, roamTarget, type Roam } from './roam';
import { EXIT_X, FOE_REACH, groundDistance, leftField, orderFor, report, strike, yawTo, type Battle, type Point } from './battle';

// The green cloaked wraith, the battleground's enemy, in native map pixels. A ghost: it glides over the dirt
// from spot to spot and reaps with its scythe at each stop; every WRAITH_FLIGHT_EVERY-th leg it rises, flies
// there and strikes down out of the air. The owner asked for no opponent yet, so it cuts the air.
export const WRAITH_HOME = { x: 1470, y: 740 };
/** Map pixels per model unit: the model is 1.9 units tall, so it stands about 72 px high. */
export const WRAITH_UNIT = 38;
/** How far from its post it wanders, and how far it keeps from scenery, in map pixels. */
export const WRAITH_ROAM = 150;
export const WRAITH_BODY = 10;
/** Ground speed in map pixels a second, gliding and flying. */
export const WRAITH_GLIDE = 24;
export const WRAITH_FLY = 62;
/** How high it flies, in model units, and how fast it climbs, in model units a second. */
export const WRAITH_ALTITUDE = 1.25;
export const WRAITH_CLIMB = 1.1;
/** One leg in this many is flown. */
export const WRAITH_FLIGHT_EVERY = 3;
const ACCEL = 46, TURN = 4.2;
/** Seconds it waits at a stop before the strike, turning to face out of the map, and after it. */
export const WRAITH_PAUSE = .9;
export const WRAITH_REST = 1;
export const WRAITH_SLASH_TIME = 1.5;
export const WRAITH_DIVE_TIME = 1.9;
/** Fractions of a strike: the scythe is fully drawn back at RAISED, lands at HIT and is held until HOLD. */
export const WRAITH_RAISED = .42;
export const WRAITH_HIT = .56;
export const WRAITH_HOLD = .72;
/** Where it faces to strike: out of the map, turned a little to the left, so the whole cut shows. */
export const WRAITH_YAW = -.35;

export type WraithMode = 'glide' | 'pause' | 'slash' | 'rest' | 'rise' | 'fly' | 'hover' | 'dive';
export type WraithState = {
  x: number; y: number; yaw: number;
  /** Ground speed in map pixels a second. */
  speed: number;
  /** Height of the hem over the ground in model units. */
  alt: number;
  mode: WraithMode; timer: number; waypoint: number;
  /** Progress of the current strike, 0..1. */
  swing: number;
  /** Strikes landed so far, and how many of them came out of the air. */
  strikes: number;
  airStrikes: number;
  roam: Roam;
};
export function createWraith(): WraithState {
  const roam = createRoam(WRAITH_HOME, WRAITH_ROAM, WRAITH_BODY, 83);
  return { ...roam.home, yaw: WRAITH_YAW, speed: 0, alt: 0, mode: 'pause', timer: WRAITH_PAUSE, waypoint: 0, swing: 0, strikes: 0, airStrikes: 0, roam };
}

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const FLAT = Math.sin(VIEW_ELEVATION);

/** A strike as two weights: `raise` draws the scythe back, `chop` brings it through. */
export function wraithSwing(swing: number): { raise: number; chop: number } {
  if (swing <= 0 || swing >= 1) return { raise: 0, chop: 0 };
  if (swing < WRAITH_RAISED) return { raise: smooth(swing / WRAITH_RAISED), chop: 0 };
  if (swing < WRAITH_HIT) { const t = (swing - WRAITH_RAISED) / (WRAITH_HIT - WRAITH_RAISED); return { raise: 1, chop: t * t }; }
  if (swing < WRAITH_HOLD) return { raise: 1, chop: 1 };
  const out = 1 - smooth((swing - WRAITH_HOLD) / (1 - WRAITH_HOLD));
  return { raise: out, chop: out };
}

/** Height during the strike out of the air: it hangs while the scythe goes up, then drops with the blade. */
export function wraithDiveHeight(swing: number): number {
  if (swing <= WRAITH_RAISED) return WRAITH_ALTITUDE;
  if (swing >= WRAITH_HIT) return 0;
  const t = (swing - WRAITH_RAISED) / (WRAITH_HIT - WRAITH_RAISED);
  return WRAITH_ALTITUDE * (1 - t * t);
}

function turn(s: WraithState, want: number, dt: number): number {
  const diff = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw));
  s.yaw += diff * (1 - Math.exp(-TURN * dt));
  return Math.abs(diff);
}

function slow(s: WraithState, dt: number) { s.speed -= Math.min(s.speed, ACCEL * 2 * dt); }

/** Moves along the planned way at up to `top`. Returns true once it has arrived (or has nowhere to go). */
function travel(s: WraithState, top: number, dt: number): boolean {
  const target = roamTarget(s.roam, s, 4);
  if (!target) return true;
  const last = s.roam.path.length <= 1;
  // Distances on the ground: the map is seen from above at an angle, so up/down pixels count for more.
  const dx = target.x - s.x, dz = (target.y - s.y) / FLAT, far = Math.hypot(dx, dz);
  if (far < .5) { s.roam.path = []; return true; }
  const off = turn(s, Math.atan2(dx, dz), dt);
  // It turns first, drifts off gently and eases up as it arrives.
  const want = top * Math.max(0, Math.cos(Math.min(off * 1.6, Math.PI / 2))) * (last ? Math.min(1, .2 + far / (top * .4)) : 1);
  s.speed += Math.min(Math.max(want - s.speed, -ACCEL * 2 * dt), ACCEL * dt);
  const step = Math.min(far, s.speed * dt);
  const x = s.x + dx / far * step, y = s.y + dz / far * step * FLAT;
  if (step > 0 && !mayStep(s.roam, x, y)) { s.speed = 0; heldUp(s.roam, s, dt); return false; }
  s.x = x; s.y = y; s.roam.held = 0;
  return false;
}

/** Advances the wraith. Returns true on the single step in which the scythe lands. */
export function stepWraith(s: WraithState, delta: number): boolean {
  const dt = Math.min(Math.max(delta, 0), .05);
  if (s.mode === 'slash' || s.mode === 'dive') {
    const before = s.swing, air = s.mode === 'dive';
    s.swing += dt / (air ? WRAITH_DIVE_TIME : WRAITH_SLASH_TIME);
    s.speed = 0;
    if (air) s.alt = wraithDiveHeight(s.swing);
    const landed = before < WRAITH_HIT && s.swing >= WRAITH_HIT;
    if (landed) { s.strikes += 1; if (air) s.airStrikes += 1; }
    if (s.swing >= 1) { s.swing = 0; s.alt = 0; s.mode = 'rest'; s.timer = WRAITH_REST; }
    return landed;
  }
  if (s.mode === 'pause' || s.mode === 'hover') {
    slow(s, dt);
    s.timer -= dt;
    const off = turn(s, WRAITH_YAW, dt);
    if (s.timer <= 0 && off < .12) { s.swing = 0; s.mode = s.mode === 'hover' ? 'dive' : 'slash'; }
    return false;
  }
  if (s.mode === 'rest') {
    slow(s, dt);
    s.timer -= dt;
    if (s.timer <= 0) {
      s.waypoint += 1;
      planLeg(s.roam, s);
      s.mode = s.waypoint % WRAITH_FLIGHT_EVERY === 0 ? 'rise' : 'glide';
    }
    return false;
  }
  if (s.mode === 'rise') {
    slow(s, dt);
    s.alt = Math.min(WRAITH_ALTITUDE, s.alt + WRAITH_CLIMB * dt);
    const target = s.roam.path[0];
    if (target) turn(s, Math.atan2(target.x - s.x, (target.y - s.y) / FLAT), dt);
    if (s.alt >= WRAITH_ALTITUDE) s.mode = 'fly';
    return false;
  }
  if (travel(s, s.mode === 'fly' ? WRAITH_FLY : WRAITH_GLIDE, dt)) {
    s.mode = s.mode === 'fly' ? 'hover' : 'pause';
    s.timer = WRAITH_PAUSE;
  }
  return false;
}

/** Map pixels it is drawn higher for each model unit it flies up. */
export const WRAITH_RISE = WRAITH_UNIT * Math.cos(VIEW_ELEVATION);

/** Goes straight for `to` over the open dirt at up to `top`. Returns the ground distance still to go. */
function approach(s: WraithState, to: Point, top: number, dt: number): number {
  const dx = to.x - s.x, dz = (to.y - s.y) / FLAT, far = Math.hypot(dx, dz);
  if (far < .5) { slow(s, dt); return far; }
  const off = turn(s, Math.atan2(dx, dz), dt * 2);
  const want = top * Math.max(.15, Math.cos(Math.min(off * 1.6, Math.PI / 2))) * Math.min(1, .2 + far / (top * .3));
  s.speed += Math.min(Math.max(want - s.speed, -ACCEL * 4 * dt), ACCEL * 2 * dt);
  const step = Math.min(far, s.speed * dt);
  s.x += dx / far * step; s.y += dz / far * step * FLAT;
  return far - step;
}

/** Advances the wraith under the battle's orders: it closes with a palace model and reaps at it, every third strike out of
 * the air; it flies to one that is far off or up in the air. Beaten, it flies off the map to the right. Returns true when a strike lands. */
export function stepWraithBattle(s: WraithState, b: Battle, delta: number): boolean {
  const f = b.fighters.wraith, order = orderFor(b, 'wraith'), dt = Math.min(Math.max(delta, 0), .05);
  let hit = false;
  if (order.kind === 'roam') stepWraith(s, delta);
  else if (order.kind === 'gone') s.speed = 0;
  else if (s.mode === 'slash' || s.mode === 'dive') {
    if (stepWraith(s, delta)) hit = strike(b, 'wraith');
    if ((s.mode as WraithMode) === 'rest') s.timer = .4;
  } else if (order.kind === 'fight') {
    const far = groundDistance(s, order.foe) - order.body, reach = FOE_REACH.wraith;
    if (s.mode === 'rest') { slow(s, dt); s.timer -= dt; if (s.timer <= 0) s.mode = 'pause'; }
    else if (!order.engage) {
      // To its post, a little left of the battleground's middle, and there it waits, facing whoever is coming.
      const left = groundDistance(s, order.stand);
      if (left > 3) approach(s, order.stand, s.alt > 0 ? WRAITH_FLY : WRAITH_GLIDE * 1.5, dt);
      else { slow(s, dt * 3); turn(s, yawTo(s, order.foe), dt); f.ready = true; }
      if (left < 70) s.alt = Math.max(0, s.alt - WRAITH_CLIMB * dt);
      s.mode = s.alt > 0 ? 'fly' : left > 3 ? 'glide' : 'pause';
    } else if (s.mode === 'rise') {
      slow(s, dt); turn(s, yawTo(s, order.foe), dt * 2);
      s.alt = Math.min(WRAITH_ALTITUDE, s.alt + WRAITH_CLIMB * 1.6 * dt);
      if (s.alt >= WRAITH_ALTITUDE) s.mode = 'fly';
    } else if (s.mode === 'fly' || s.mode === 'hover') {
      s.mode = 'fly';
      if (far > reach) approach(s, order.foe, WRAITH_FLY * 1.7, dt);
      else { slow(s, dt * 3); if (turn(s, yawTo(s, order.foe), dt * 2) < .25) { s.speed = 0; s.mode = 'dive'; s.swing = 0; } }
    } else if (s.alt > 0) s.alt = Math.max(0, s.alt - WRAITH_CLIMB * dt);
    else if (far > 110 || order.air || (far <= reach && s.strikes % 3 === 2)) s.mode = 'rise';
    else if (far > reach) { s.mode = 'glide'; approach(s, order.foe, WRAITH_GLIDE * 2.4, dt); }
    else { s.mode = 'pause'; slow(s, dt * 3); if (turn(s, yawTo(s, order.foe), dt * 2) < .2) { s.speed = 0; s.mode = 'slash'; s.swing = 0; } }
  } else if (order.kind === 'home') {
    const far = approach(s, s.roam.home, WRAITH_FLY, dt);
    if (far < 70) s.alt = Math.max(0, s.alt - WRAITH_CLIMB * dt);
    s.mode = s.alt > 0 ? 'fly' : 'glide';
    if (far < 1 && s.alt === 0) { f.home = true; s.mode = 'rest'; s.timer = WRAITH_REST; s.speed = 0; s.roam.path = []; }
  } else {
    // Beaten: up and away over the right edge of the map.
    s.alt = Math.min(WRAITH_ALTITUDE, s.alt + WRAITH_CLIMB * dt);
    s.mode = 'fly';
    approach(s, { x: EXIT_X + 40, y: s.y }, WRAITH_FLY * 1.5, dt);
    if (s.x >= EXIT_X) { leftField(b, 'wraith'); s.speed = 0; }
  }
  report(f, s.x, s.y, s.alt * WRAITH_RISE, s.alt > .5);
  return hit;
}
