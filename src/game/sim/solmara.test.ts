import { describe, expect, it } from 'vitest';
import { WORLD, WORLD_ORIGIN } from '../map-size';
import { arrowStops } from './arrow-block';
import { canStand } from './ground';
import { VIEW_ELEVATION } from './player';
import { clearFlight, createSolmara, solmaraShot, stepArrow, stepSolmara, ARROW_LIFT, ARROW_STUCK, SHOT, SOLMARA_HEIGHT, SOLMARA_ROAM, SOLMARA_STRIDE_UNITS, type Arrow } from './solmara';

const FLAT = Math.sin(VIEW_ELEVATION);
const arrow = (x: number, y: number, angle: number): Arrow => ({ x, y, dx: Math.sin(angle), dy: Math.cos(angle) * FLAT, flown: 0, stuck: -1 });

describe('Solmara the archer', () => {
  it('strolls on open ground and looses one arrow at each stop', () => {
    const s = createSolmara();
    let loosed = 0, ground = 0;
    for (let i = 0; i < 240 * 60; i++) {
      const x = s.x, y = s.y;
      if (stepSolmara(s, 1 / 60)) {
        loosed++;
        const a = s.arrows[s.arrows.length - 1];
        expect(a).toBeDefined();
        // It leaves along the line she is aiming down.
        if (a) expect(Math.atan2(a.dx, a.dy / FLAT)).toBeCloseTo(Math.atan2(s.aim.x - s.x, (s.aim.y - s.y) / FLAT), 6);
      }
      ground += Math.hypot(s.x - x, (s.y - y) / FLAT);
      expect(canStand(s.x, s.y, 2)).toBe(true);
      expect(Math.hypot(s.x - s.roam.home.x, s.y - s.roam.home.y)).toBeLessThanOrEqual(SOLMARA_ROAM * 1.5);
    }
    expect(loosed).toBeGreaterThanOrEqual(8);
    expect(loosed).toBe(s.shots);
    expect(ground).toBeGreaterThan(200);
    // Her steps cover exactly the ground she travels, so her feet do not slide.
    expect(s.gait).toBeCloseTo(ground / (SOLMARA_STRIDE_UNITS * SOLMARA_HEIGHT) * Math.PI * 2, 5);
  });
  it('draws fully and holds before loosing, then lets the string go', () => {
    expect(solmaraShot(SHOT.drawn).draw).toBe(1);
    expect(SHOT.loose - SHOT.drawn).toBeGreaterThanOrEqual(.5);
    expect(solmaraShot(SHOT.loose - .01).draw).toBe(1);
    expect(solmaraShot(SHOT.loose - .01).nock).toBe(1);
    expect(solmaraShot(SHOT.loose + .01).draw).toBe(0);
    expect(solmaraShot(SHOT.loose + .01).kick).toBeGreaterThan(.9);
    expect(solmaraShot(SHOT.nocked * .3).draw).toBe(0);
  });
  it('flies an arrow dead straight: it never leaves its line', () => {
    const a = arrow(1300, 700, 1.1), from = { x: a.x, y: a.y };
    for (let i = 0; i < 60; i++) {
      expect(stepArrow(a, 1 / 60)).toBe(true);
      // Off the line by nothing: the cross product of its travel with its line stays zero.
      expect((a.x - from.x) * a.dy - (a.y - from.y) * a.dx).toBeCloseTo(0, 6);
      expect(a.dx).toBe(Math.sin(1.1));
    }
    expect(a.flown).toBeGreaterThan(300);
  });
  it('strikes what stands in its way and stays stuck there for a while', () => {
    // From her lawn straight down the picture: the south wall is in the way.
    const a = arrow(710, 650, 0);
    let steps = 0;
    while (a.stuck < 0 && steps++ < 600) expect(stepArrow(a, 1 / 60)).toBe(true);
    expect(a.stuck).toBe(0);
    expect(arrowStops(a.x, a.y - ARROW_LIFT)).toBe(true);
    expect(a.x).toBeCloseTo(710, 6);
    expect(Math.abs(a.flown - clearFlight(710, 650, a.dx, a.dy, 2000))).toBeLessThanOrEqual(5);
    const at = { x: a.x, y: a.y };
    expect(stepArrow(a, 1)).toBe(true);
    expect(a).toMatchObject(at);
    expect(stepArrow(a, ARROW_STUCK)).toBe(false);
  });
  it('with nothing in its way flies on out of the map', () => {
    // Across the open battleground to the right.
    const a = arrow(1300, 700, Math.PI / 2);
    let alive = true, steps = 0;
    while (alive && steps++ < 1200) alive = stepArrow(a, 1 / 60);
    expect(alive).toBe(false);
    expect(a.stuck).toBe(-1);
    expect(a.x).toBeGreaterThan(WORLD.width - WORLD_ORIGIN.x);
    expect(a.y).toBeCloseTo(700, 6);
  });
});
