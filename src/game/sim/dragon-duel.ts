import type { Point } from './ground';
import { REAPER_HITS, REAPER_LEAP } from './reaper';

// The Fight button's duel, in native map pixels and seconds: the fire dragon flies over to the horned reaper on the
// right of the battleground, the two trade blows for a few rounds, and the dragon flies home. Nobody wins.
/** How far west of the reaper the dragon hangs, and how high, in model units. */
export const DUEL_GAP = 105;
export const DUEL_HEIGHT = .8;
/** A round: the dragon breathes fire, then the reaper leaps at it. */
export const DUEL_ROUND = 5;
export const DUEL_ROUNDS = 3;
export const DUEL_TIME = DUEL_ROUND * DUEL_ROUNDS + .4;
const BLAZE = [.4, 2.1] as const, LEAP_FROM = 2.2;
/** How far toward the dragon the reaper's leap carries it, in map pixels. */
const LUNGE = 45;

/** What the dragon's flight and the reaper share. `call` is the button press; the dragon writes `phase` and `time`, the reaper `foe`. */
export type Duel = { call: boolean; phase: 'none' | 'coming' | 'clash'; time: number; foe: Point };
export const createDuel = (foe: Point): Duel => ({ call: false, phase: 'none', time: 0, foe: { ...foe } });

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export type DuelBeat = {
  /** The dragon is breathing fire. */ blaze: boolean;
  /** Seconds into the reaper's leap, or null while it stands. */ leap: number | null;
  /** How hard the reaper's blow is still knocking the dragon back, 0..1. */ knock: number;
  /** How far the reaper has lunged toward the dragon, in map pixels. */ lunge: number;
};

/** What happens `time` seconds into the clash. */
export function duelBeat(time: number): DuelBeat {
  if (time < 0 || time >= DUEL_ROUND * DUEL_ROUNDS) return { blaze: false, leap: null, knock: 0, lunge: 0 };
  const t = time % DUEL_ROUND, into = t - LEAP_FROM, leap = into >= 0 && into < REAPER_LEAP.over ? into : null;
  const since = into - (REAPER_HITS.leapUp[0] ?? REAPER_LEAP.top);
  return {
    blaze: t >= BLAZE[0] && t < BLAZE[1],
    leap,
    knock: since >= 0 && since < .8 ? Math.min(1, since / .08) * (1 - since / .8) : 0,
    lunge: leap === null ? 0 : LUNGE * smooth((leap - .55) / .7) * (1 - smooth((leap - 1.6) / .8)),
  };
}
