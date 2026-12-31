import { canStand, clearLine, findPath, nearestFree, GROUND_BOUNDS, type Point } from './ground';
import { VIEW_ELEVATION } from './player';

// A model's wandering: it picks an open spot near its home, walks there round the scenery, stops, and picks another.
export type Roam = {
  home: Point;
  /** How far from home it wanders, in map px. */
  reach: number;
  /** How far its feet keep from scenery, in map px. */
  body: number;
  seed: number;
  /** Corners still to walk to; the last one is where it stops. */
  path: Point[];
  /** Seconds it has been held up by scenery in its way. */
  held: number;
};

/** Stands the model on the open spot nearest to where it was placed and gives it its wandering ground. */
export function createRoam(placed: Point, reach: number, body: number, seed: number): Roam {
  const home = nearestFree(placed, body + 2) ?? { x: placed.x, y: placed.y };
  return { home, reach, body, seed, path: [], held: 0 };
}

function random(roam: Roam): number {
  let t = (roam.seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const length = (from: Point, path: Point[]) => path.reduce((sum, p, i) => { const a = path[i - 1] ?? from; return sum + Math.hypot(p.x - a.x, p.y - a.y); }, 0);

/** Picks the next spot to walk to and the way there. False when no spot could be found this time. */
export function planLeg(roam: Roam, from: Point): boolean {
  roam.held = 0;
  for (let n = 0; n < 16; n++) {
    const angle = random(roam) * Math.PI * 2, far = roam.reach * Math.sqrt(random(roam));
    const to = { x: roam.home.x + Math.cos(angle) * far, y: roam.home.y + Math.sin(angle) * far * .7 };
    if (!canStand(to.x, to.y, roam.body + 4) || Math.hypot(to.x - from.x, to.y - from.y) < 45) continue;
    const path = findPath(from, to, roam.body);
    if (!path || !path.length || length(from, path) > roam.reach * 3) continue;
    roam.path = path;
    return true;
  }
  roam.path = [];
  return false;
}

/** The corner to walk to now, dropping the ones already reached; null once the model has arrived. With `sight`, a corner
 * counts as reached only once the next one is in plain sight from where the model stands: a model that turns off early
 * (a wide `near`) must not cut the corner through the scenery the way went round. */
export function roamTarget(roam: Roam, at: Point, near = 3, sight = false): Point | null {
  while (roam.path.length > 1) {
    const p = roam.path[0], next = roam.path[1];
    if (!p || Math.hypot(p.x - at.x, p.y - at.y) >= near) break;
    if (sight && next && !clearLine(at, next, Math.max(2, roam.body - 3))) break;
    roam.path.shift();
  }
  return roam.path[0] ?? null;
}

/** True when the model may step to (x, y); a little closer to scenery than its planned way keeps. */
export const mayStep = (roam: Roam, x: number, y: number) => canStand(x, y, Math.max(2, roam.body - 3));

/** Called while scenery holds the model up: after a moment it looks for a fresh way to the same spot. */
export function heldUp(roam: Roam, at: Point, dt: number) {
  roam.held += dt;
  if (roam.held < .8) return;
  roam.held = 0;
  const goal = roam.path[roam.path.length - 1];
  const path = goal ? findPath(at, goal, roam.body) : null;
  if (path && path.length) roam.path = path; else planLeg(roam, at);
}

const FLAT = Math.sin(VIEW_ELEVATION);
const inBounds = (p: Point): Point => ({ x: Math.min(Math.max(p.x, GROUND_BOUNDS.left + 8), GROUND_BOUNDS.right - 8), y: Math.min(Math.max(p.y, GROUND_BOUNDS.top + 8), GROUND_BOUNDS.bottom - 8) });

/**
 * The corner to make for on the way to `to`, planned round the scenery and planned again when `to` has moved; null once
 * the model is within `near` of it. Where either end lies off the traced ground (open dirt), that stretch is walked straight.
 */
export function routeTo(roam: Roam, at: Point, to: Point, near = 3): Point | null {
  if (Math.hypot(to.x - at.x, to.y - at.y) < near) { roam.path = []; return null; }
  const goal = roam.path[roam.path.length - 1];
  if (!goal || Math.hypot(goal.x - to.x, goal.y - to.y) > Math.max(near, 10)) {
    const from = inBounds(at), end = inBounds(to);
    // By the roads, and through a gap too tight for its usual berth (the palace gate) rather than straight over the scenery.
    const path = [roam.body, 6, 4].filter((body, i) => i === 0 || body < roam.body).reduce<Point[] | null>((found, body) => found ?? findPath(from, end, body, true), null) ?? [];
    if (Math.hypot(from.x - at.x, from.y - at.y) > 1) path.unshift(from);
    const last = path[path.length - 1];
    if (!last || Math.hypot(last.x - to.x, last.y - to.y) > 1) path.push({ x: to.x, y: to.y });
    roam.path = path; roam.held = 0;
  }
  return roamTarget(roam, at, 4);
}

const inside = (p: Point) => p.x >= GROUND_BOUNDS.left && p.x < GROUND_BOUNDS.right && p.y >= GROUND_BOUNDS.top && p.y < GROUND_BOUNDS.bottom;

type Runner = { x: number; y: number; yaw: number; speed: number; gait: number; roam: Roam };

/** Turns the model toward `want` and returns how far off it still is. */
export function turnTo(s: { yaw: number }, want: number, rate: number, dt: number): number {
  const diff = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw));
  s.yaw += diff * (1 - Math.exp(-rate * dt));
  return Math.abs(diff);
}

/** Ground distance within which a walker steps round someone in its way, and how near its goal it stops minding them. */
const AVOID = 30, SETTLE = 48;

/** Walks the model to `to` by the roads at up to `pace` map px a second, its walk cycle advancing `stride` px a cycle,
 * stepping round any of `others` standing or walking in its way. True once it is there. */
export function runTo(s: Runner, to: Point, pace: number, stride: number, dt: number, near = 3, others: readonly Point[] = []): boolean {
  const target = routeTo(s.roam, s, to, near);
  if (!target) { s.speed = 0; return true; }
  const dx = target.x - s.x, dz = (target.y - s.y) / FLAT, far = Math.hypot(dx, dz);
  if (far < 1e-3) { s.roam.path.shift(); return false; }
  let ux = dx / far, uz = dz / far;
  if (Math.hypot(to.x - s.x, (to.y - s.y) / FLAT) > SETTLE) for (const o of others) {
    const ox = o.x - s.x, oz = (o.y - s.y) / FLAT, d = Math.hypot(ox, oz);
    if (d < 1 || d > AVOID || (ox * ux + oz * uz) / d < .3) continue;
    // It goes round on the side the other is not.
    const side = ux * oz - uz * ox >= 0 ? 1 : -1, push = 1.6 * (1 - d / AVOID);
    ux += side * uz * push; uz -= side * dx / far * push;
  }
  const bent = Math.hypot(ux, uz) || 1;
  ux /= bent; uz /= bent;
  const off = turnTo(s, Math.atan2(ux, uz), 8, dt);
  const want = pace * Math.max(0, Math.cos(Math.min(off * 1.3, Math.PI / 2)));
  s.speed += Math.min(Math.max(want - s.speed, -pace * 6 * dt), pace * 3 * dt);
  const step = Math.min(far, s.speed * dt);
  // Stepping aside never takes it onto scenery: there it keeps to its way.
  if (!mayStep(s.roam, s.x + ux * step, s.y + uz * step * FLAT) && inside(s)) {
    ux = dx / far; uz = dz / far;
    // Having stepped aside it may find scenery between it and the next corner: then it plans its way afresh from where it stands.
    if (step > 0 && canStand(s.x, s.y, 2) && !canStand(s.x + ux * step, s.y + uz * step * FLAT, 2)) { s.roam.path = []; s.speed = 0; return false; }
  }
  s.x += ux * step; s.y += uz * step * FLAT;
  s.gait += step / stride * Math.PI * 2;
  return false;
}
