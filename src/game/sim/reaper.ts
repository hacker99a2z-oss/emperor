import { VIEW_ELEVATION } from './player';
import { EXIT_X, FOE_REACH, groundDistance, leftField, orderFor, report, strike, yawTo, type Battle, type Point } from './battle';

// The horned reaper on the battleground's open dirt, in native map pixels. It stands on the four spear-tipped
// rods that hang from its waist and walks on them forward, to its left, back and to its right, always facing out
// of the map, so four legs of the way bring it home again. After each it attacks, in turn: a slanting chop from
// above, its back bones round both sides into a stab, and a leap off the pressed-down rods with the scythe in
// both hands. With no enemy it shows both leaps by turns.
export const REAPER_HOME = { x: 1800, y: 770 };
/** Map pixels per model unit: it is 1.9 units to the horns, so it stands about 80 px high under its wings. */
export const REAPER_UNIT = 42;
/** Turned a little to the left of straight out of the map, so the scythe and both wings show. */
export const REAPER_YAW = -.35;
/** Length of one walk and its top speed, in model units over the ground. */
export const REAPER_WALK = 1.7;
export const REAPER_SPEED = .8;
const ACCEL = 1.6;
/** Seconds it stands before and after an attack. */
export const REAPER_PAUSE = .35;
export const REAPER_REST = .6;

export type ReaperAttack = 'chop' | 'claws' | 'leapUp' | 'leapDown';
/** Where its enemy is: up in the air, on the ground, or nowhere. */
export type ReaperEnemy = 'air' | 'ground' | null;
export const REAPER_WALKS = ['forward', 'left', 'back', 'right'] as const;
export type ReaperWalk = typeof REAPER_WALKS[number];
/** Each walk's way in its own frame: x to its left, z ahead of it. */
export const REAPER_WAYS: Record<ReaperWalk, { x: number; z: number }> = {
  forward: { x: 0, z: 1 }, left: { x: 1, z: 0 }, back: { x: 0, z: -1 }, right: { x: -1, z: 0 },
};
/** Seconds each attack takes, and the moment in it that lands (each of the back bones' three pairs has its own). */
export const REAPER_ATTACK_TIME: Record<ReaperAttack, number> = { chop: 1.6, claws: 2.5, leapUp: 2.6, leapDown: 2.6 };
export const REAPER_HITS: Record<ReaperAttack, readonly number[]> = { chop: [.88], claws: [1.18, 1.4, 1.62], leapUp: [1.3], leapDown: [1.66] };

/** The leap, in seconds: the rods press down, spring straight, it rises, hangs, falls and lands bent. */
export const REAPER_LEAP = { pressed: .4, spring: .6, off: .7, top: 1.1, fall: 1.42, land: 1.66, up: 1.95, over: 2.45 } as const;
/** How high it leaps, in model units. */
export const REAPER_HEIGHT = 1.2;

// Its rods in this order; opposite pairs step together. Where each one stands, in its own frame.
export const REAPER_FEET = [{ x: .4, z: .62 }, { x: -.4, z: .62 }, { x: .82, z: -.12 }, { x: -.82, z: -.12 }] as const;
const PAIRS = [[0, 3], [1, 2]] as const;
const STEP_TIME = .24, STEP_HEIGHT = .2, STEP_AT = .1;

export type ReaperFoot = { /** Over the ground from home, in model units. */ x: number; z: number; lift: number; fromX: number; fromZ: number };
export type ReaperState = {
  /** Its spot on the map in native px, and from home over the ground in model units. */
  x: number; y: number; gx: number; gz: number;
  speed: number;
  mode: 'walk' | 'pause' | 'attack' | 'rest';
  walk: ReaperWalk; attack: ReaperAttack;
  /** Seconds into the attack, or left of a stop. */
  timer: number;
  /** How far of this walk is done. */
  gone: number;
  turn: number; leaps: number;
  enemy: ReaperEnemy;
  /** Height over the ground in model units, and how far the rods are pressed down, 0..1. */
  alt: number; press: number;
  feet: ReaperFoot[];
  /** The pair in the air and how far through its step, or -1. */
  stepping: number; stepped: number;
  hits: number;
  /** What it was doing before a duel stopped it, to take up again after. */
  held: { mode: ReaperState['mode']; attack: ReaperAttack; timer: number } | null;
  /** In a battle: the way it turns to face its opponent (null: its everyday facing), how far a leap carries it toward
   * the opponent in map px, and how many attacks it has made. */
  face: number | null; lunge: Point; combo: number;
};

const COS = Math.cos(REAPER_YAW), SIN = Math.sin(REAPER_YAW), FLAT = Math.sin(VIEW_ELEVATION);
/** From its own frame to the ground. */
const out = (x: number, z: number) => ({ x: x * COS + z * SIN, z: z * COS - x * SIN });
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export function createReaper(): ReaperState {
  return {
    ...REAPER_HOME, gx: 0, gz: 0, speed: 0, mode: 'pause', walk: 'right', attack: 'chop', timer: 1, gone: 0, turn: 0, leaps: 0, enemy: null, alt: 0, press: 0,
    feet: REAPER_FEET.map(f => { const p = out(f.x, f.z); return { ...p, lift: 0, fromX: p.x, fromZ: p.z }; }), stepping: -1, stepped: 0, hits: 0, held: null, face: null, lunge: { x: 0, y: 0 }, combo: 0,
  };
}

/** The leap that suits the enemy: up at one in the air, down on one on the ground, by turns when there is none. */
export function reaperLeap(enemy: ReaperEnemy, leaps: number): ReaperAttack {
  if (enemy) return enemy === 'air' ? 'leapUp' : 'leapDown';
  return leaps % 2 ? 'leapDown' : 'leapUp';
}

/** Height and press of the rods, `t` seconds into a leap. */
export function reaperLeapAt(t: number): { alt: number; press: number } {
  const k = REAPER_LEAP;
  if (t < k.spring) return { alt: 0, press: smooth(t / k.pressed) };
  if (t < k.off) return { alt: 0, press: 1 - ((t - k.spring) / (k.off - k.spring)) ** 2 };
  if (t < k.top) return { alt: REAPER_HEIGHT * (1 - (1 - (t - k.off) / (k.top - k.off)) ** 2), press: 0 };
  if (t < k.fall) return { alt: REAPER_HEIGHT, press: 0 };
  if (t < k.land) return { alt: REAPER_HEIGHT * (1 - ((t - k.fall) / (k.land - k.fall)) ** 2), press: 0 };
  if (t < k.up) return { alt: 0, press: .85 * smooth((t - k.land) / .1) };
  return { alt: 0, press: .85 * (1 - smooth((t - k.up) / (k.over - k.up))) };
}

/** Puts down and lifts the rods: a planted one never slides; a pair steps when the body has left it behind. */
function stepFeet(s: ReaperState, dt: number) {
  const way = REAPER_WAYS[s.walk], ahead = s.mode === 'walk' ? s.speed * STEP_TIME * 1.1 : 0;
  const homes = REAPER_FEET.map(f => { const p = out(f.x + way.x * ahead, f.z + way.z * ahead); return { x: s.gx + p.x, z: s.gz + p.z }; });
  const off = (i: number) => { const f = s.feet[i], h = homes[i]; return f && h ? Math.hypot(h.x - f.x, h.z - f.z) : 0; };
  if (s.stepping < 0) {
    const worst = PAIRS.map(p => Math.max(...p.map(off))), next = (worst[1] ?? 0) > (worst[0] ?? 0) ? 1 : 0;
    if ((worst[next] ?? 0) < (s.mode === 'walk' ? STEP_AT : .03)) return;
    s.stepping = next; s.stepped = 0;
    for (const i of PAIRS[next] ?? []) { const f = s.feet[i]; if (f) { f.fromX = f.x; f.fromZ = f.z; } }
  }
  s.stepped = Math.min(1, s.stepped + dt / STEP_TIME);
  const k = smooth(s.stepped);
  for (const i of PAIRS[s.stepping] ?? []) {
    const f = s.feet[i], h = homes[i];
    if (!f || !h) continue;
    f.x = f.fromX + (h.x - f.fromX) * k; f.z = f.fromZ + (h.z - f.fromZ) * k;
    f.lift = s.stepped < 1 ? STEP_HEIGHT * Math.sin(Math.PI * s.stepped) : 0;
  }
  if (s.stepped >= 1) s.stepping = -1;
}

/** A duel holds it where it is, standing (`leap` null) or `leap` seconds into a leap at its enemy in the air. */
export function holdReaper(s: ReaperState, leap: number | null, delta: number) {
  s.held ??= { mode: s.mode, attack: s.attack, timer: s.timer };
  s.speed = 0;
  if (leap === null) { s.mode = 'pause'; s.alt = s.press = 0; }
  else { s.mode = 'attack'; s.attack = 'leapUp'; s.timer = leap; Object.assign(s, reaperLeapAt(leap)); }
  stepFeet(s, Math.min(Math.max(delta, 0), .05));
}

/** After a duel it goes on with what it was doing. */
export function releaseReaper(s: ReaperState) {
  if (!s.held) return;
  Object.assign(s, s.held, { held: null, alt: 0, press: 0 });
}

/** Advances the reaper. Returns true on each single step in which a strike lands. */
export function stepReaper(s: ReaperState, delta: number): boolean {
  const dt = Math.min(Math.max(delta, 0), .05);
  if (s.mode === 'attack') {
    const before = s.timer;
    s.timer += dt;
    if (s.attack === 'leapUp' || s.attack === 'leapDown') Object.assign(s, reaperLeapAt(s.timer));
    const landed = REAPER_HITS[s.attack].some(hit => before < hit && s.timer >= hit);
    if (landed) s.hits += 1;
    if (s.timer >= REAPER_ATTACK_TIME[s.attack]) { s.mode = 'rest'; s.timer = REAPER_REST; s.alt = s.press = 0; }
    return landed;
  }
  if (s.mode === 'walk') {
    const left = REAPER_WALK - s.gone;
    s.speed = Math.min(REAPER_SPEED, s.speed + ACCEL * dt, Math.sqrt(2 * ACCEL * Math.max(0, left)) + .02);
    const go = Math.min(left, s.speed * dt), way = REAPER_WAYS[s.walk], p = out(way.x * go, way.z * go);
    s.gone += go; s.gx += p.x; s.gz += p.z;
    s.x = REAPER_HOME.x + s.gx * REAPER_UNIT; s.y = REAPER_HOME.y + s.gz * REAPER_UNIT * FLAT;
    if (s.gone >= REAPER_WALK - 1e-6) { s.mode = 'pause'; s.timer = REAPER_PAUSE; s.speed = 0; }
  } else {
    s.timer -= dt;
    if (s.timer <= 0 && s.stepping < 0) {
      if (s.mode === 'rest') {
        s.walk = REAPER_WALKS[s.turn % 4] ?? 'forward'; s.turn += 1;
        s.mode = 'walk'; s.gone = 0;
      } else {
        const kind = s.turn % 3;
        s.attack = kind === 0 ? 'chop' : kind === 1 ? 'claws' : reaperLeap(s.enemy, s.leaps++);
        s.mode = 'attack'; s.timer = 0;
        return false;
      }
    }
  }
  stepFeet(s, dt);
  return false;
}

/** Its speed crossing the battleground, in model units a second, and map pixels it is drawn higher for each unit of height. */
export const REAPER_STRIDE = 1.3;
export const REAPER_RISE = REAPER_UNIT * Math.cos(VIEW_ELEVATION);
const COMBO: readonly ('chop' | 'claws' | 'leap')[] = ['chop', 'claws', 'leap'];

/** How much of its lunge a leap has carried it, 0..1, `t` seconds into the leap. */
export const reaperLunge = (t: number) => smooth((t - .55) / .7) * (1 - smooth((t - 1.6) / .8));

/** Walks on its rods straight for `to`, any way, without turning. Returns the map pixels of ground still to go. */
function stride(s: ReaperState, to: Point, dt: number): number {
  const dx = (to.x - s.x) / REAPER_UNIT, dz = (to.y - s.y) / (REAPER_UNIT * FLAT), far = Math.hypot(dx, dz);
  if (far < .03) { s.speed = 0; if (s.mode === 'walk') { s.mode = 'pause'; s.timer = 0; } return 0; }
  const ox = dx * COS - dz * SIN, oz = dz * COS + dx * SIN;
  s.walk = Math.abs(ox) > Math.abs(oz) ? (ox > 0 ? 'left' : 'right') : (oz > 0 ? 'forward' : 'back');
  s.mode = 'walk';
  s.speed = Math.min(REAPER_STRIDE, s.speed + ACCEL * 2 * dt, Math.sqrt(2 * ACCEL * far) + .05);
  const go = Math.min(far, s.speed * dt);
  s.gx += dx / far * go; s.gz += dz / far * go;
  s.x = REAPER_HOME.x + s.gx * REAPER_UNIT; s.y = REAPER_HOME.y + s.gz * REAPER_UNIT * FLAT;
  return (far - go) * REAPER_UNIT;
}

/** Advances the reaper under the battle's orders: it turns on a palace model in reach and attacks with the chop, the back
 * bones and the leap in turn, and walks up to one that keeps its distance. Beaten, it walks off the map to the right. Returns true when a strike lands. */
export function stepReaperBattle(s: ReaperState, b: Battle, delta: number): boolean {
  const f = b.fighters.reaper, order = orderFor(b, 'reaper'), dt = Math.min(Math.max(delta, 0), .05);
  let hit = false;
  if (order.kind === 'roam') { s.face = null; stepReaper(s, delta); }
  else if (order.kind === 'gone') s.speed = 0;
  else if (s.mode === 'attack') { if (stepReaper(s, delta)) hit = strike(b, 'reaper'); }
  else {
    if (order.kind === 'fight') {
      const far = groundDistance(s, order.foe) - order.body;
      s.timer -= dt;
      // It walks to its post, a little left of the battleground's middle, and waits there for whoever comes first.
      const post = Math.hypot(order.stand.x - s.x, order.stand.y - s.y);
      if (!order.engage && post > 3) { s.face = null; stride(s, order.stand, dt); }
      else if (far > FOE_REACH.reaper && order.engage) { s.face = null; stride(s, order.foe, dt); }
      else {
        if (!order.engage) f.ready = true;
        if (s.mode === 'walk') { s.mode = 'pause'; s.timer = .2; }
        s.speed = 0; s.face = yawTo(s, order.foe);
        if (far <= FOE_REACH.reaper && s.timer <= 0 && s.stepping < 0) {
          const kind = COMBO[s.combo++ % COMBO.length];
          s.attack = kind === 'leap' ? (order.air ? 'leapUp' : 'leapDown') : kind ?? 'chop';
          s.mode = 'attack'; s.timer = 0;
          // A leap carries it at its opponent, as far as the blade needs.
          const dx = order.foe.x - s.x, dy = order.foe.y - s.y, px = Math.hypot(dx, dy), go = Math.min(45, Math.max(0, px - 28));
          s.lunge = px > 0 ? { x: dx / px * go, y: dy / px * go } : { x: 0, y: 0 };
        }
      }
    } else if (order.kind === 'home') {
      s.face = null;
      if (stride(s, REAPER_HOME, dt) === 0) { f.home = true; s.gx = s.gz = 0; s.x = REAPER_HOME.x; s.y = REAPER_HOME.y; s.turn = 0; s.mode = 'rest'; s.timer = REAPER_REST; }
    } else {
      s.face = null;
      stride(s, { x: EXIT_X + 40, y: s.y }, dt);
      if (s.x >= EXIT_X) { leftField(b, 'reaper'); s.speed = 0; s.mode = 'pause'; }
    }
    stepFeet(s, dt);
  }
  report(f, s.x, s.y, s.alt * REAPER_RISE, false);
  return hit;
}
