import { WORLD } from '../map-size';
import { VIEW_ELEVATION } from './player';

// The Fight button's battle, in native map pixels and seconds: the five palace models come out to the battleground
// and fight its two models. Everyone has health. A palace model whose health runs out goes home to the palace; a
// battleground model whose health runs out leaves the map to the right. Each model's own sim moves and strikes; this
// module only holds who fights whom, where to stand, and what each blow costs.
export type Point = { x: number; y: number };
export const PALACE = ['orc', 'barbarian', 'golem', 'dragon', 'solmara'] as const;
export const FOES = ['wraith', 'reaper'] as const;
export type FighterId = typeof PALACE[number] | typeof FOES[number];
export const FIGHTERS: readonly FighterId[] = [...PALACE, ...FOES];

export const BATTLE_HEALTH: Record<FighterId, number> = { orc: 100, barbarian: 100, golem: 120, dragon: 140, solmara: 80, wraith: 340, reaper: 340 };
/** Health one landed blow takes (the dragon's fire lands twice a second while it burns). */
export const BATTLE_DAMAGE: Record<FighterId, number> = { orc: 15, barbarian: 9, golem: 22, dragon: 7, solmara: 30, wraith: 20, reaper: 13 };
/** Ground distance from the striker (for the archer: from her arrow) within which a blow lands. */
const REACH: Record<FighterId, number> = { orc: 62, barbarian: 62, golem: 66, dragon: 200, solmara: 70, wraith: 78, reaper: 92 };
/** How far from a model's ground spot its body reaches: blows land on the body, not on the spot. */
const BODY: Record<FighterId, number> = { orc: 0, barbarian: 0, golem: 0, dragon: 45, solmara: 0, wraith: 0, reaper: 0 };
/** Whom each palace model goes for first; with that one beaten it turns on the other. */
const FIRST: Record<typeof PALACE[number], typeof FOES[number]> = { orc: 'wraith', golem: 'wraith', solmara: 'wraith', barbarian: 'reaper', dragon: 'reaper' };
/** Where each palace model stands to fight, from its opponent's spot: close enough that its weapon reaches the body. */
export const BATTLE_STAND: Record<typeof PALACE[number], Point> = {
  orc: { x: -38, y: 0 }, barbarian: { x: -27, y: -18 }, golem: { x: -24, y: 22 }, dragon: { x: -100, y: 0 }, solmara: { x: -200, y: 36 },
};
/** Once in place the archer holds her ground while her opponent is within this ground distance: she never backs away from one that comes for her. */
const BOWSHOT = 300;
/** A battleground model goes no farther than this from its post after an opponent. */
const LEASH = 320;
/** Where each battleground model waits for the palace models: a little left of the battleground's middle, no farther. */
export const FOE_POST: Record<typeof FOES[number], Point> = { wraith: { x: 1600, y: 630 }, reaper: { x: 1650, y: 790 } };
/** A battleground model within this ground distance of a palace model stays and strikes; farther off it closes in. */
export const FOE_REACH: Record<typeof FOES[number], number> = { wraith: 44, reaper: 50 };
/** Past this x a beaten battleground model is off the map and gone. */
export const EXIT_X = WORLD.width + 150;
/** Palace models never follow an opponent past this x: the dirt ends at the map's right edge. */
const FIELD_RIGHT = WORLD.width - 150;

export type Fighter = {
  id: FighterId; side: 'palace' | 'foe';
  hp: number; max: number;
  /** Its ground spot and how far above it the body is drawn (flying, leaping), written by its own sim each step. */
  x: number; y: number; rise: number; air: boolean;
  /** idle: its everyday life. fight: in the battle. home: walking back to its post. leave: beaten, going off to the right. gone: off the map. */
  state: 'idle' | 'fight' | 'home' | 'leave' | 'gone';
  target: FighterId | null;
  /** A palace model: in place and striking. A battleground model: has reached the post where it waits. */ ready: boolean;
  /** Back at its post. */ home: boolean;
  /** Seconds left of the flash from the last blow it took. */ hurt: number;
};
export type Battle = {
  phase: 'none' | 'on' | 'over'; time: number; winner: 'palace' | 'foe' | null;
  fighters: Record<FighterId, Fighter>;
  /** The palace side's fortune this battle: scales its blows, so either side can win. */
  luck: number; seed: number;
  /** Blows landed so far and where the last one fell, for the burst drawn on it. */
  blows: number; blow: Point;
};

const FLAT = Math.sin(VIEW_ELEVATION);
/** Distance on the ground: the map is seen at a slant, so up/down pixels count for more. */
export const groundDistance = (a: Point, b: Point) => Math.hypot(b.x - a.x, (b.y - a.y) / FLAT);
/** The way to face from a to b. */
export const yawTo = (a: Point, b: Point) => Math.atan2(b.x - a.x, (b.y - a.y) / FLAT);

export function createBattle(): Battle {
  const make = (id: FighterId, side: Fighter['side']): Fighter => ({ id, side, hp: BATTLE_HEALTH[id], max: BATTLE_HEALTH[id], x: 0, y: 0, rise: 0, air: false, state: 'idle', target: null, ready: false, home: true, hurt: 0 });
  const fighters = Object.fromEntries([...PALACE.map(id => [id, make(id, 'palace')] as const), ...FOES.map(id => [id, make(id, 'foe')] as const)]) as Record<FighterId, Fighter>;
  return { phase: 'none', time: 0, winner: null, fighters, luck: 1, seed: 1, blows: 0, blow: { x: 0, y: 0 } };
}

function random(b: Battle): number {
  let t = (b.seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The Fight button: everyone to full health and into the battle; a battleground model that had left comes back in from the right. False while a battle is on. */
export function startBattle(b: Battle, seed = 1): boolean {
  if (b.phase === 'on') return false;
  b.phase = 'on'; b.time = 0; b.winner = null; b.seed = seed | 0;
  b.luck = .72 + .7 * random(b);
  for (const id of FIGHTERS) { const f = b.fighters[id]; f.hp = f.max; f.state = 'fight'; f.ready = false; f.home = false; f.hurt = 0; f.target = null; }
  assign(b);
  return true;
}

const fighting = (f: Fighter) => f.state === 'fight';
const gap = (from: Point, to: Fighter) => groundDistance(from, to) - BODY[to.id];

function assign(b: Battle) {
  const foes = FOES.map(id => b.fighters[id]).filter(fighting), heroes = PALACE.map(id => b.fighters[id]).filter(fighting);
  for (const id of PALACE) {
    const f = b.fighters[id];
    if (!fighting(f)) continue;
    const first = b.fighters[FIRST[id]], target = fighting(first) ? first.id : foes[0]?.id ?? null;
    // Turning on the other one, it has that way still to walk.
    if (f.target && target !== f.target) f.ready = false;
    f.target = target;
  }
  for (const id of FOES) {
    const f = b.fighters[id];
    if (!fighting(f)) continue;
    const near = (list: Fighter[]) => list.reduce<Fighter | null>((best, h) => !best || gap(f, h) < gap(f, best) ? h : best, null);
    const now = f.target ? b.fighters[f.target] : null;
    // It keeps the one it is fighting while that one stands in reach; else whoever is in reach, else whoever has come to fight.
    if (now && fighting(now) && gap(f, now) <= FOE_REACH[id] + 14) continue;
    const reach = heroes.filter(h => gap(f, h) <= FOE_REACH[id] + 14), ready = heroes.filter(h => h.ready);
    f.target = (near(reach) ?? near(ready) ?? near(heroes))?.id ?? null;
  }
}

/** Advances the battle: who fights whom, and when it is over. Each model's own sim does the moving and striking. */
export function stepBattle(b: Battle, delta: number) {
  const dt = Math.min(Math.max(delta, 0), .05), all = FIGHTERS.map(id => b.fighters[id]);
  for (const f of all) f.hurt = Math.max(0, f.hurt - dt);
  if (b.phase === 'on') {
    b.time += dt;
    assign(b);
    const palace = PALACE.some(id => fighting(b.fighters[id])), foes = FOES.some(id => fighting(b.fighters[id]));
    if (palace && foes) return;
    // One side is beaten: whoever still stands goes back to its post.
    b.phase = 'over'; b.winner = palace ? 'palace' : 'foe';
    for (const f of all) if (fighting(f)) { f.state = 'home'; f.home = false; f.ready = false; f.target = null; }
  } else if (b.phase === 'over' && all.every(f => f.state !== 'home' || f.home)) {
    for (const f of all) { if (f.state === 'home') f.state = 'idle'; f.hp = f.max; }
    b.phase = 'none';
  }
}

export type Order =
  | { kind: 'roam' } | { kind: 'home' } | { kind: 'leave' } | { kind: 'gone' }
  | { kind: 'fight';
      /** The opponent's ground spot, whether it is up in the air, and how far its body reaches from that spot. */
      foe: Point; air: boolean; body: number;
      /** Where a palace model stands to fight it. */ stand: Point;
      /** For a battleground model: `stand` is its post, where it waits; with `engage` it leaves the post for its opponent. */ engage: boolean };

/** What this model should be doing now. */
export function orderFor(b: Battle, id: FighterId): Order {
  const f = b.fighters[id];
  if (f.state === 'idle' || (f.state === 'home' && f.home)) return { kind: 'roam' };
  if (f.state !== 'fight') return { kind: f.state };
  const t = f.target ? b.fighters[f.target] : null;
  if (!t) return { kind: 'roam' };
  const foe = { x: t.x, y: t.y };
  if (f.side === 'foe') {
    // It waits at its post for whoever comes first and strikes the one that reaches it. It goes out to one that keeps
    // its distance (the archer) only once nobody else is still on the way.
    const post = FOE_POST[id as typeof FOES[number]], near = gap(f, t) <= FOE_REACH[id as typeof FOES[number]] + 14;
    const arrived = PALACE.every(h => !fighting(b.fighters[h]) || b.fighters[h].ready);
    return { kind: 'fight', foe, air: t.air, body: BODY[t.id], stand: post, engage: near || (f.ready && t.ready && arrived && groundDistance(post, t) <= LEASH) };
  }
  // Until its opponent is at its post, a palace model makes for where that one will be standing.
  // The dragon and the archer, who fight from a distance, keep their place while it stays near its post, so neither backs
  // away as it steps up to them and nobody is chased across the map.
  const off = BATTLE_STAND[id as typeof PALACE[number]], post = FOE_POST[t.id as typeof FOES[number]];
  const ranged = id === 'dragon' || id === 'solmara';
  const at = !t.ready || (ranged && groundDistance(t, post) <= 70) ? post : t, x = Math.min(at.x, FIELD_RIGHT);
  if (id === 'solmara' && f.ready && groundDistance(f, t) <= BOWSHOT) return { kind: 'fight', foe, air: t.air, body: BODY[t.id], stand: { x: f.x, y: f.y }, engage: true };
  return { kind: 'fight', foe, air: t.air, body: BODY[t.id], stand: { x: x + off.x, y: at.y + off.y }, engage: true };
}

/** A blow by `id` at its opponent, struck from `from` (its own spot unless given). Returns true when it lands. */
export function strike(b: Battle, id: FighterId, from?: Point): boolean {
  const f = b.fighters[id], t = f.target ? b.fighters[f.target] : null;
  if (b.phase !== 'on' || !fighting(f) || !t || !fighting(t)) return false;
  if (gap(from ?? f, t) > REACH[id]) return false;
  t.hp = Math.max(0, t.hp - BATTLE_DAMAGE[id] * (f.side === 'palace' ? b.luck : 1) * (.8 + .4 * random(b)));
  t.hurt = .28;
  b.blows += 1; b.blow = { x: t.x, y: t.y - t.rise };
  if (t.hp <= 0) { t.state = t.side === 'palace' ? 'home' : 'leave'; t.home = false; t.ready = false; t.target = null; }
  return true;
}

/** A battleground model has walked off the map. */
export function leftField(b: Battle, id: FighterId) { const f = b.fighters[id]; if (f.state === 'leave') f.state = 'gone'; }

/** The flash a model shows for a moment when a blow lands on it, as a CSS filter. */
export const hurtFilter = (f: Fighter) => f.hurt > 0 ? 'brightness(1.45) sepia(.5) saturate(3) hue-rotate(-30deg)' : '';

/** The dragon flies, so it would be there long before the others: it sets off once one of those on foot is nearly at the fight, or none of them is left. */
export function dragonCalled(b: Battle): boolean {
  const walkers = PALACE.filter(id => id !== 'dragon' && fighting(b.fighters[id]));
  return !walkers.length || walkers.some(id => {
    const f = b.fighters[id], order = orderFor(b, id);
    return f.ready || (order.kind === 'fight' && groundDistance(f, order.stand) < 260);
  });
}

/** The others a walker steps round on its way: everyone on the ground and still on the map. */
export function crowd(b: Battle, id: FighterId): Point[] {
  return FIGHTERS.filter(o => o !== id && b.fighters[o].state !== 'gone' && !b.fighters[o].air && b.fighters[o].rise < 12).map(o => b.fighters[o]);
}

/** Each sim reports where its model is. */
export function report(f: Fighter, x: number, y: number, rise = 0, air = false) { f.x = x; f.y = y; f.rise = rise; f.air = air; }
