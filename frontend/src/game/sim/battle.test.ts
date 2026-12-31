import { describe, expect, it } from 'vitest';
import { createBattle, groundDistance, startBattle, stepBattle, strike, BATTLE_HEALTH, EXIT_X, FOE_POST, FOES, PALACE, type Battle } from './battle';
import { canStand, onRoad } from './ground';
import { WORLD } from '../map-size';
import { createOrc, stepOrcBattle } from './orc';
import { createBarbarian, stepBarbarianBattle } from './barbarian';
import { createGolem, stepGolemBattle } from './golem';
import { createSolmara, stepSolmaraBattle } from './solmara';
import { createFireDragon, stepFireDragonBattle } from './fire-dragon';
import { createWraith, stepWraithBattle } from './wraith';
import { createReaper, stepReaperBattle } from './reaper';

function field() {
  const b = createBattle();
  const m = { orc: createOrc(), barbarian: createBarbarian(), golem: createGolem(), solmara: createSolmara(), dragon: createFireDragon(), wraith: createWraith(), reaper: createReaper() };
  const hits = { orc: 0, barbarian: 0, golem: 0, solmara: 0, dragon: 0, wraith: 0, reaper: 0 };
  const seen = { dive: false, slash: false, attacks: new Set<string>(), air: false, ground: false };
  const step = (dt = 1 / 60) => {
    stepBattle(b, dt);
    if (stepOrcBattle(m.orc, b, dt)) hits.orc++;
    if (stepBarbarianBattle(m.barbarian, b, dt)) hits.barbarian++;
    if (stepGolemBattle(m.golem, b, dt)) hits.golem++;
    if (stepSolmaraBattle(m.solmara, b, dt)) hits.solmara++;
    if (stepFireDragonBattle(m.dragon, b, dt)) { hits.dragon++; if (m.dragon.height > .3) seen.air = true; else seen.ground = true; }
    if (stepWraithBattle(m.wraith, b, dt)) hits.wraith++;
    if (stepReaperBattle(m.reaper, b, dt)) hits.reaper++;
    if (m.wraith.mode === 'dive') seen.dive = true;
    if (m.wraith.mode === 'slash') seen.slash = true;
    if (b.phase === 'on' && m.reaper.mode === 'attack') seen.attacks.add(m.reaper.attack);
  };
  const run = (seconds: number, until: (b: Battle) => boolean) => { for (let t = 0; t < seconds && !until(b); t += 1 / 60) step(); };
  return { b, m, hits, seen, step, run };
}

describe('the Fight button\'s battle', () => {
  it('leaves everyone to their everyday life until Fight is pressed', () => {
    const { b, m, run } = field();
    run(20, () => false);
    expect(b.phase).toBe('none');
    expect(m.orc.x).toBeLessThan(1300);
    for (const id of [...PALACE, ...FOES]) expect(b.fighters[id].hp).toBe(BATTLE_HEALTH[id]);
  });

  it('brings all five palace models out to fight the two battleground models with every attack they have', () => {
    const { b, hits, seen, run } = field();
    run(3, () => false);
    expect(startBattle(b, 7)).toBe(true);
    expect(startBattle(b, 7)).toBe(false);
    run(240, x => x.phase !== 'on');
    expect(b.phase).not.toBe('on');
    for (const id of [...PALACE, ...FOES]) expect(hits[id], id).toBeGreaterThan(0);
    expect(seen.slash && seen.dive).toBe(true);
    expect([...seen.attacks].sort()).toEqual(expect.arrayContaining(['chop', 'claws']));
    expect([...seen.attacks].some(a => a.startsWith('leap'))).toBe(true);
    expect(seen.air && seen.ground).toBe(true);
  });

  for (const [winner, seed] of [['palace', 0], ['foe', 0]] as const) {
    it(`sends the beaten side away when the ${winner} side wins`, () => {
      // Find a seed whose fortune gives this side the win.
      let done: ReturnType<typeof field> | null = null;
      for (let s = seed + 1; s < 60 && !done; s++) {
        const f = field();
        startBattle(f.b, s * 7919 + 13);
        f.run(300, x => x.phase !== 'on');
        if (f.b.winner === winner) done = f;
      }
      expect(done, `no battle won by ${winner}`).not.toBeNull();
      if (!done) return;
      const { b, m, run } = done;
      run(120, x => x.phase === 'none' && FOES.every(id => x.fighters[id].state !== 'leave'));
      expect(b.phase).toBe('none');
      // Palace models are all back at their posts, whoever won.
      for (const who of [m.orc, m.barbarian, m.golem, m.solmara, m.dragon]) expect(Math.hypot(who.x - who.roam.home.x, who.y - who.roam.home.y)).toBeLessThan(230);
      if (winner === 'palace') {
        for (const id of FOES) { expect(b.fighters[id].state).toBe('gone'); expect(b.fighters[id].x).toBeGreaterThanOrEqual(EXIT_X); }
        // Pressed again, they come back in and fight.
        expect(startBattle(b, 3)).toBe(true);
        run(14, () => false);
        expect(Math.min(m.wraith.x, m.reaper.x)).toBeLessThan(EXIT_X - 100);
      } else {
        // Whoever of the two still stood is back at its post; the palace models are all home.
        expect(FOES.some(id => b.fighters[id].state === 'idle')).toBe(true);
        if (b.fighters.reaper.state === 'idle') expect(Math.hypot(m.reaper.x - 1800, m.reaper.y - 770)).toBeLessThan(120);
        for (const id of PALACE) expect(b.fighters[id].state).toBe('idle');
      }
    });
  }

  it('keeps the battleground models waiting a little left of the middle until a palace model reaches them', () => {
    const { b, m, hits, run } = field();
    run(3, () => false);
    startBattle(b, 7);
    // The battleground is the dirt from x 1230 to the map's right edge.
    const middle = (1230 + WORLD.width) / 2;
    for (const id of FOES) { expect(FOE_POST[id].x).toBeLessThan(middle); expect(FOE_POST[id].x).toBeGreaterThan(middle - 150); }
    const walkers = [m.orc, m.barbarian, m.golem, m.solmara, m.dragon];
    const close = () => walkers.some(w => FOES.some(id => groundDistance(w, b.fighters[id]) < 150));
    run(60, close);
    expect(close()).toBe(true);
    for (const id of FOES) {
      expect(groundDistance(b.fighters[id], FOE_POST[id]), id).toBeLessThan(6);
      expect(hits[id], id).toBe(0);
    }
    // They strike once it is there, and never go far from their posts after anyone.
    let far = 0;
    run(240, x => { for (const id of FOES) if (x.fighters[id].state === 'fight') far = Math.max(far, groundDistance(x.fighters[id], FOE_POST[id])); return x.phase !== 'on'; });
    expect(hits.wraith + hits.reaper).toBeGreaterThan(0);
    expect(far).toBeLessThan(330);
  });

  it('walks the four on foot to the fight by the road, round the scenery, at a walk', () => {
    const { b, m, step } = field();
    for (let t = 0; t < 3; t += 1 / 60) step();
    startBattle(b, 7);
    const feet = { orc: m.orc, barbarian: m.barbarian, golem: m.golem, solmara: m.solmara };
    const steps = { orc: 0, barbarian: 0, golem: 0, solmara: 0 }, off = { ...steps };
    for (let t = 0; t < 70 && b.phase === 'on' && !PALACE.every(id => id === 'dragon' || b.fighters[id].ready || b.fighters[id].state !== 'fight'); t += 1 / 60) {
      step();
      for (const id of ['orc', 'barbarian', 'golem', 'solmara'] as const) {
        const w = feet[id];
        expect(w.speed, id).toBeLessThanOrEqual(46.5);
        if (w.speed < 1 || w.x >= 1700 || b.fighters[id].state !== 'fight') continue;
        expect(canStand(w.x, w.y, 2), `${id} at ${Math.round(w.x)},${Math.round(w.y)}`).toBe(true);
        steps[id]++; if (!onRoad(w.x, w.y)) off[id]++;
      }
    }
    for (const id of ['orc', 'barbarian', 'golem', 'solmara'] as const) { expect(steps[id], id).toBeGreaterThan(300); expect(off[id] / steps[id], id).toBeLessThan(.3); }
  });

  it('lands a blow only on an opponent within reach', () => {
    const b = createBattle();
    startBattle(b, 1);
    Object.assign(b.fighters.orc, { x: 100, y: 100 }); Object.assign(b.fighters.wraith, { x: 400, y: 100 });
    expect(strike(b, 'orc')).toBe(false);
    Object.assign(b.fighters.orc, { x: 365, y: 100 });
    expect(strike(b, 'orc')).toBe(true);
    expect(b.fighters.wraith.hp).toBeLessThan(BATTLE_HEALTH.wraith);
  });
});
