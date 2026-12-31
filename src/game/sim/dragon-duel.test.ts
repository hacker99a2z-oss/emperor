import { describe, expect, it } from 'vitest';
import { DUEL_GAP, duelBeat } from './dragon-duel';
import { createFireDragon, startDragonDuel, stepFireDragon } from './fire-dragon';
import { REAPER_HOME } from './reaper';

describe('the Fight button', () => {
  it('flies the dragon to the right-hand enemy to fight it, then home again', () => {
    const dragon = createFireDragon();
    expect(startDragonDuel(dragon, REAPER_HOME)).toBe(true);
    let flew = false, burnt = false, arrived = 0;
    for (let t = 0; t < 90 && dragon.duel !== 'none'; t += 1 / 60) {
      stepFireDragon(dragon, 1 / 60);
      if (dragon.duel === 'out' && dragon.height > .5) flew = true;
      if (dragon.duel === 'clash') {
        arrived ||= t;
        expect(Math.abs(dragon.x - (REAPER_HOME.x - DUEL_GAP))).toBeLessThan(30);
        expect(dragon.height).toBeGreaterThan(.3);
        if (dragon.blaze > .9) burnt = true;
        // Pressing again mid-fight changes nothing.
        expect(startDragonDuel(dragon, REAPER_HOME)).toBe(false);
      }
    }
    expect(flew).toBe(true);
    expect(arrived).toBeGreaterThan(0);
    expect(arrived).toBeLessThan(12);
    expect(burnt).toBe(true);
    expect(dragon.duel).toBe('none');
    expect(Math.hypot(dragon.x - dragon.roam.home.x, dragon.y - dragon.roam.home.y)).toBeLessThan(5);
  });

  it('has the enemy strike back', () => {
    const blows = [0, 1, 2].map(round => duelBeat(round * 5 + 3.6));
    for (const blow of blows) { expect(blow.leap).not.toBeNull(); expect(blow.knock).toBeGreaterThan(0); }
  });
});
