import { describe, expect, it } from 'vitest';
import rig from './solmara-rig.json';
import { BOW, createSolmaraPose, solmaraPose, SOLMARA_STANCE_SHARE } from './solmara-pose';

const still = { gait: 0, walk: 0, time: 0, turning: 0, aim: 0, draw: 0, pull: 0, nock: 0, kick: 0 };
describe("Solmara's pose", () => {
  it('keeps a planted foot fixed on the ground while she walks over it', () => {
    const pose = createSolmaraPose(), stride = .6;
    // Right foot is planted for the first part of the cycle: its ankle moves back exactly as far as she goes forward.
    const at = (gait: number) => { solmaraPose({ ...still, walk: 1, gait }, 0, pose); return pose.ankles.right; };
    const a = at(.3), b = at(1.5);
    expect((1.5 - .3) / (2 * Math.PI)).toBeLessThan(SOLMARA_STANCE_SHARE);
    expect(a[2] - b[2]).toBeCloseTo(stride * (1.5 - .3) / (2 * Math.PI), 4);
    expect(a[1]).toBeCloseTo((rig.RFoot.head[1] ?? 0), 2);
  });
  it('never stretches a leg past its length', () => {
    const pose = createSolmaraPose();
    const thigh = Math.hypot(...rig.RKnee.head.map((v, k) => v - (rig.RLeg.head[k] ?? 0))), shin = Math.hypot(...rig.RFoot.head.map((v, k) => v - (rig.RKnee.head[k] ?? 0)));
    for (let gait = 0; gait < 6.3; gait += .1) {
      solmaraPose({ ...still, walk: 1, gait }, 0, pose);
      const hip = [rig.RLeg.head[0]! + pose.hips[0], rig.RLeg.head[1]! + pose.hips[1], rig.RLeg.head[2]! + pose.hips[2]];
      expect(Math.hypot(pose.ankles.right[0] - hip[0]!, pose.ankles.right[1] - hip[1]!, pose.ankles.right[2] - hip[2]!)).toBeLessThanOrEqual(thigh + shin + .02);
    }
  });
  it('draws the string hand back from the bow hand by the draw length', () => {
    const pose = createSolmaraPose();
    solmaraPose({ ...still, aim: 1, nock: 1 }, 0, pose);
    const rest = Math.hypot(...pose.hands.right.map((v, k) => v - (pose.hands.left[k] ?? 0)));
    solmaraPose({ ...still, aim: 1, nock: 1, draw: 1, pull: 1 }, 0, pose);
    const drawn = Math.hypot(...pose.hands.right.map((v, k) => v - (pose.hands.left[k] ?? 0)));
    expect(drawn - rest).toBeGreaterThan(BOW.draw * .5);
    expect(pose.bow.string).toBeCloseTo(BOW.brace + BOW.draw, 6);
  });
  it('lets the hair trail and settle on its springs', () => {
    const pose = createSolmaraPose();
    for (let k = 0; k < 120; k++) solmaraPose({ ...still, walk: 1, gait: k * .08, time: k / 60 }, 1 / 60, pose);
    expect(pose.springs.hair[0]?.x ?? 0).toBeGreaterThan(.1);
    // The tip lags the root.
    expect(pose.springs.hair[2]?.x).not.toBeCloseTo(pose.springs.hair[0]?.x ?? 0, 3);
  });
});
