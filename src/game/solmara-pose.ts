// Solmara's body as pure maths, in her skeleton's own space (1 unit tall, ground at y = 0, facing +z).
// The figurine is sculpted mid-stride with its legs crossed, so every bone is turned from that bind pose toward where the pose wants it:
// planted-foot walk with two-bone leg reach, swinging arms, the archer's draw, and hair and cape that lag on springs.
// Joint positions come from scripts/solmara/build_solmara.py.
import rig from './solmara-rig.json';
import { about, add, arc, cross, dot, inv, len, mul, qmul, sub, turn, unit, X, Y, Z, type Quat, type Vec } from './pose-math';
import { SHOT_HEIGHT_UNITS, SOLMARA_STANCE } from './sim/solmara';

export const SOLMARA_BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'RArm', 'RFore', 'RHand', 'LArm', 'LFore', 'LHand', 'RLeg', 'RKnee', 'RFoot', 'LLeg', 'LKnee', 'LFoot',
  'Hair1', 'Hair2', 'Hair3', 'CapeL1', 'CapeL2', 'CapeR1', 'CapeR2', 'CapeB1', 'CapeB2'] as const;
export type SolmaraBone = typeof SOLMARA_BONES[number];
type Joint = { parent: string | null; head: number[]; tail: number[] };
const JOINTS = rig as Record<SolmaraBone, Joint>;
const vec = (a: number[]): Vec => [a[0] ?? 0, a[1] ?? 0, a[2] ?? 0];
const HEAD = Object.fromEntries(SOLMARA_BONES.map(n => [n, vec(JOINTS[n].head)])) as Record<SolmaraBone, Vec>;
const TAIL = Object.fromEntries(SOLMARA_BONES.map(n => [n, vec(JOINTS[n].tail)])) as Record<SolmaraBone, Vec>;
const BIND = Object.fromEntries(SOLMARA_BONES.map(n => [n, unit(sub(TAIL[n], HEAD[n]))])) as Record<SolmaraBone, Vec>;
const LENGTH = Object.fromEntries(SOLMARA_BONES.map(n => [n, len(sub(TAIL[n], HEAD[n]))])) as Record<SolmaraBone, number>;

/** Share of the cycle a foot spends on the ground. */
export const SOLMARA_STANCE_SHARE = .6;
const HEEL_STRIKE = .3, TOE_OFF = .5, FOOT_LIFT = .06, HEEL_RISE = .07;
/** How far to each side of her middle a foot lands: under its own hip, a warrior's square tread rather than one foot before the other. */
export const SOLMARA_TREAD = .058;
/** The bow: how far the string sits behind the grip at rest, how far she draws it, and half its height. */
export const BOW = { brace: .1, draw: .3, half: .36 } as const;
/** The line of the shot in her own space: off to her bow-arm side and dead level, as the arrow then flies. */
const SHOT_LINE: Vec = [Math.sin(SOLMARA_STANCE), 0, Math.cos(SOLMARA_STANCE)];

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const frac = (v: number) => v - Math.floor(v);
const mix = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export type SolmaraPoseInput = {
  gait: number;
  /** 0 standing to 1 walking. */
  walk: number;
  time: number;
  /** Turning speed in radians a second: hair and cape swing out against it. */
  turning: number;
  aim: number; draw: number; pull: number; nock: number; kick: number;
};
/** A spring that follows a target with lag and overshoot. */
type Spring = { x: number; z: number; vx: number; vz: number };
export type SolmaraPose = {
  /** Each bone's turn relative to its parent. */
  local: Record<SolmaraBone, Quat>;
  /** How far the hips sit from their bind position. */
  hips: Vec;
  /** The bow's grip and turn (its x axis is the line of the shot, y its upper limb), and the string's pull behind the grip. */
  bow: { at: Vec; turn: Quat; string: number; flex: number };
  /** Where the feet's ankles are, for the checks. */
  ankles: { right: Vec; left: Vec };
  hands: { right: Vec; left: Vec };
  springs: { hair: Spring[]; back: Spring[]; left: Spring[]; right: Spring[] };
};

const spring = (): Spring => ({ x: 0, z: 0, vx: 0, vz: 0 });
export function createSolmaraPose(): SolmaraPose {
  const local = Object.fromEntries(SOLMARA_BONES.map(n => [n, [0, 0, 0, 1] as Quat])) as Record<SolmaraBone, Quat>;
  return { local, hips: [0, 0, 0], bow: { at: [0, 0, 0], turn: [0, 0, 0, 1], string: BOW.brace, flex: 0 }, ankles: { right: [0, 0, 0], left: [0, 0, 0] }, hands: { right: [0, 0, 0], left: [0, 0, 0] },
    springs: { hair: [spring(), spring(), spring()], back: [spring(), spring()], left: [spring(), spring()], right: [spring(), spring()] } };
}

/** One foot's plan at phase p of its cycle: ankle ahead of the hip, sole clearance and toe-down pitch. */
function footPlan(p: number, reach: number): { z: number; lift: number; pitch: number } {
  if (p < SOLMARA_STANCE_SHARE) {
    const u = p / SOLMARA_STANCE_SHARE;
    return { z: reach * (1 - 2 * u), lift: 0, pitch: -HEEL_STRIKE * (1 - smooth(u / .2)) + TOE_OFF * smooth((u - .6) / .4) };
  }
  const v = (p - SOLMARA_STANCE_SHARE) / (1 - SOLMARA_STANCE_SHARE);
  return { z: reach * (2 * smooth(v) - 1), lift: FOOT_LIFT * Math.sin(Math.PI * v), pitch: TOE_OFF - (TOE_OFF + HEEL_STRIKE) * smooth(v) };
}

/** Two-bone reach: where the middle joint goes so the end lands on `target` (or as near as the limb allows), bending toward `pole`. */
export function reach(root: Vec, target: Vec, upper: number, lower: number, pole: Vec): { mid: Vec; end: Vec } {
  const to = sub(target, root), far = Math.min(Math.max(len(to), Math.abs(upper - lower) + 1e-4), (upper + lower) * .999);
  const dir = unit(to), along = (upper * upper + far * far - lower * lower) / (2 * far), out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const side = unit(sub(pole, mul(dir, dot(pole, dir))));
  return { mid: add(add(root, mul(dir, along)), mul(side, out)), end: add(root, mul(dir, far)) };
}

function follow(s: Spring, x: number, z: number, stiff: number, damp: number, dt: number) {
  s.vx += ((x - s.x) * stiff - s.vx * damp) * dt; s.vz += ((z - s.z) * stiff - s.vz * damp) * dt;
  s.x += s.vx * dt; s.z += s.vz * dt;
}

/** Writes the pose for this moment into `out`, moving its hair and cape springs on by `dt` seconds. */
export function solmaraPose(i: SolmaraPoseInput, dt: number, out: SolmaraPose): SolmaraPose {
  const w = i.walk, g = i.gait, a = i.aim;
  const world = {} as Record<SolmaraBone, Quat>, at = {} as Record<SolmaraBone, Vec>;
  // Pelvis: it stays square to her path, with only a trace of turn and drop, and she leans into the march.
  const yaw = .035 * w * Math.cos(g), roll = -.02 * w * Math.sin(g), breath = Math.sin(i.time * 1.7);
  world.Hips = qmul(qmul(about(Y, yaw), about(Z, roll)), about(X, .05 * w));
  const hipAt = (y: number): Vec => [HEAD.Hips[0] - .012 * w * Math.sin(g), y, HEAD.Hips[2]];
  // Feet: planted to the ground she covers; standing, they rest side by side under her hips, both legs straight.
  const stride = .6 * SOLMARA_STANCE_SHARE / 2;
  const plan = (phase: number, side: number, restZ: number, base: number) => {
    const f = footPlan(frac(phase), stride);
    const walkAt: Vec = [side * SOLMARA_TREAD, base + f.lift + Math.max(0, f.pitch) * HEEL_RISE, HEAD.Hips[2] + f.z];
    return { ankle: mix([side * (SOLMARA_TREAD + .012), base, HEAD.Hips[2] + restZ], walkAt, w), pitch: f.pitch * w };
  };
  const right = plan(g / (2 * Math.PI), -1, 0, HEAD.RFoot[1]), left = plan(g / (2 * Math.PI) + .5, 1, 0, HEAD.LFoot[1]);
  // The hips ride as high as the straighter leg allows: they rise over a planted foot and sink between steps.
  let hipY = HEAD.Hips[1] - .004;
  for (const [leg, knee, foot, ankle] of [['RLeg', 'RKnee', 'RFoot', right.ankle], ['LLeg', 'LKnee', 'LFoot', left.ankle]] as const) {
    const joint = add(hipAt(0), turn(world.Hips, sub(HEAD[leg], HEAD.Hips)));
    const most = (len(sub(HEAD[knee], HEAD[leg])) + len(sub(HEAD[foot], HEAD[knee]))) * .985;
    const flat = Math.hypot(ankle[0] - joint[0], ankle[2] - joint[2]);
    hipY = Math.min(hipY, ankle[1] + Math.sqrt(Math.max(.01, most * most - flat * flat)) - joint[1]);
  }
  at.Hips = hipAt(hipY);
  out.hips = sub(at.Hips, HEAD.Hips);
  const place = (bone: SolmaraBone, parent: SolmaraBone) => { at[bone] = add(at[parent], turn(world[parent], sub(HEAD[bone], HEAD[parent]))); };
  for (const [leg, knee, foot, target, pitch, side] of [['RLeg', 'RKnee', 'RFoot', right, right.pitch, -1], ['LLeg', 'LKnee', 'LFoot', left, left.pitch, 1]] as const) {
    place(leg, 'Hips');
    const bent = reach(at[leg], target.ankle, len(sub(HEAD[knee], HEAD[leg])), len(sub(HEAD[foot], HEAD[knee])), [side * .04, 0, 1]);
    world[leg] = arc(unit(sub(HEAD[knee], HEAD[leg])), unit(sub(bent.mid, at[leg])));
    world[knee] = arc(unit(sub(HEAD[foot], HEAD[knee])), unit(sub(bent.end, bent.mid)));
    world[foot] = about(X, pitch);
    at[knee] = bent.mid; at[foot] = bent.end;
  }
  out.ankles.right = at.RFoot; out.ankles.left = at.LFoot;
  // Trunk: the chest turns against the hips; aiming, she looks down the shot.
  world.Spine = qmul(qmul(about(Y, -.6 * yaw), about(Z, .3 * roll)), about(X, .04 * w));
  world.Chest = qmul(qmul(about(Y, -2.2 * yaw + .5 * a), about(Z, -.3 * roll)), about(X, .015 * breath + .05 * w));
  const look = (1 - a) * .18 * Math.sin(i.time * .45) + a * .95;
  world.Neck = about(Y, look * .45);
  world.Head = qmul(about(Y, look), about(X, .03 * Math.sin(i.time * .7) - .04 * a));
  place('Spine', 'Hips'); place('Chest', 'Spine'); place('Neck', 'Chest'); place('Head', 'Neck'); place('RArm', 'Chest'); place('LArm', 'Chest');
  // Arms: they swing against the legs; the bow arm swings less. Aiming, the bow arm goes straight down the shot
  // and the string hand comes back to the jaw.
  const armLength = (s: 'R' | 'L') => [len(sub(HEAD[`${s}Fore`], HEAD[`${s}Arm`])), len(sub(HEAD[`${s}Hand`], HEAD[`${s}Fore`]))] as const;
  const hang = (s: 'R' | 'L', base: Vec, swing: number, bend: number) => {
    const [upper, lower] = armLength(s), elbow = add(at[`${s}Arm`], mul(turn(about(X, -swing), unit(base)), upper));
    return { elbow, hand: add(elbow, mul(turn(about(X, -swing - bend), unit(base)), lower)) };
  };
  const swing = -.4 * w * Math.cos(g);
  const rightHang = hang('R', [-.16, -1, .02], swing, .22 + .3 * w * Math.max(0, swing + .2));
  const leftHang = hang('L', [.24, -1, .04], -.5 * swing, .3 + .1 * w);
  const [lu, ll] = armLength('L'), [ru, rl] = armLength('R');
  // The bow hand goes out along the shot at the height the arrow flies; the arm is as good as straight.
  const rise = SHOT_HEIGHT_UNITS - at.LArm[1], out0 = Math.sqrt(Math.max(.01, ((lu + ll) * .97) ** 2 - rise * rise));
  const bowHand = add(add(at.LArm, mul(SHOT_LINE, out0)), [0, rise - .012 * i.kick, 0]);
  const grip = add(bowHand, mul(SHOT_LINE, LENGTH.LHand * .5));
  const stringHand = sub(grip, mul(SHOT_LINE, BOW.brace + .01 + BOW.draw * i.pull + .05 * i.kick));
  const solve = (s: 'R' | 'L', hung: { elbow: Vec; hand: Vec }, aimed: Vec, pole: Vec, upper: number, lower: number) => {
    const shoulder = at[`${s}Arm`], target = mix(hung.hand, aimed, a);
    const bent = reach(shoulder, target, upper, lower, mix(sub(hung.elbow, shoulder), pole, a));
    world[`${s}Arm`] = arc(BIND[`${s}Arm`], unit(sub(bent.mid, shoulder)));
    world[`${s}Fore`] = arc(BIND[`${s}Fore`], unit(sub(bent.end, bent.mid)));
    world[`${s}Hand`] = world[`${s}Fore`];
    at[`${s}Fore`] = bent.mid; at[`${s}Hand`] = bent.end;
    return bent;
  };
  const leftArm = solve('L', leftHang, bowHand, [0, -1, .2], lu, ll);
  solve('R', rightHang, stringHand, add(mul(SHOT_LINE, -1), [-.2, .25, -.3]), ru, rl);
  out.hands.right = at.RHand; out.hands.left = at.LHand;
  // The bow rides in the left palm: carried upright with its top tipped forward, raised onto the shot when aiming.
  const fore = unit(sub(leftArm.end, leftArm.mid));
  const palm = add(leftArm.end, mul(fore, LENGTH.LHand * .5));
  const line = unit(mix(unit([.25, .1, 1]), SHOT_LINE, a)), up = unit(mix(unit([.1, 1, .5]), [.06, 1, 0], a));
  const limb = unit(sub(up, mul(line, dot(up, line)))), first = arc(X, line), side = turn(first, Y);
  out.bow.at = palm;
  out.bow.turn = qmul(about(line, Math.atan2(dot(line, cross(side, limb)), dot(side, limb))), first);
  // Loosed, the string snaps forward and rings.
  out.bow.string = BOW.brace + BOW.draw * i.draw - .025 * i.kick * Math.cos(i.kick * 38);
  out.bow.flex = i.draw;
  // Hair and cape: they trail behind her walk, bounce with each step, swing out of a turn and stir in the breeze.
  const bounce = w * Math.cos(2 * g), breezeX = .05 * Math.sin(i.time * 1.3) + .03 * Math.sin(i.time * 2.9 + 1), breezeZ = .045 * Math.sin(i.time * .9 + 2) + .02 * Math.sin(i.time * 2.3);
  const swingOut = -Math.max(-1, Math.min(1, i.turning * .12)), step = Math.min(dt, .034);
  const chain = (springs: Spring[], x: number, z: number, stiff: number, damp: number) => {
    let tx = x, tz = z;
    for (const s of springs) { follow(s, tx, tz, stiff, damp, step); tx = s.x; tz = s.z; }
  };
  if (step > 0) {
    chain(out.springs.hair, .3 * w + .1 * bounce + breezeX - .2 * i.kick - .1 * a, swingOut + breezeZ - .25 * a + .05 * w * Math.sin(g), 70, 5.5);
    chain(out.springs.back, .26 * w + .07 * bounce + breezeX * .8, swingOut * .8 + breezeZ * .6 + .05 * w * Math.sin(g), 45, 5);
    chain(out.springs.left, .14 * w + .05 * bounce + breezeX * .6, .08 * w + swingOut * .7 + breezeZ * .7 + .06 * w * Math.sin(g), 45, 5);
    chain(out.springs.right, .14 * w - .05 * bounce + breezeX * .6, -.08 * w + swingOut * .7 + breezeZ * .7 + .06 * w * Math.sin(g), 45, 5);
  }
  const hung = (s: Spring | undefined, share: number): Quat => s ? qmul(about(X, s.x * share), about(Z, s.z * share)) : [0, 0, 0, 1];
  const [h1, h2, h3] = out.springs.hair, [b1, b2] = out.springs.back, [l1, l2] = out.springs.left, [r1, r2] = out.springs.right;
  // Body bones turn relative to their parents; hair and cape hang from the head and hips by their springs.
  for (const name of SOLMARA_BONES) {
    const parent = JOINTS[name].parent as SolmaraBone | null, mine = world[name];
    if (mine) out.local[name] = parent && world[parent] ? qmul(inv(world[parent]), mine) : mine;
  }
  // The head's own turn is taken out of the first hair bone, so the mane lags behind a look instead of whipping round with it.
  out.local.Hair1 = qmul(about(Y, -look * .35), hung(h1, 1)); out.local.Hair2 = hung(h2, .6); out.local.Hair3 = hung(h3, .6);
  const level = inv(world.Hips);
  out.local.CapeB1 = qmul(level, hung(b1, 1)); out.local.CapeB2 = hung(b2, .7);
  out.local.CapeL1 = qmul(level, hung(l1, 1)); out.local.CapeL2 = hung(l2, .7);
  out.local.CapeR1 = qmul(level, hung(r1, 1)); out.local.CapeR2 = hung(r2, .7);
  return out;
}
export { Z as SOLMARA_FORWARD };
