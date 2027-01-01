import { describe, expect, it } from 'vitest';
import { deviceTier, lighter, modelDpr, TIERS } from './quality';

describe('quality', () => {
  it('treats phones with 1-2 GB of memory as low devices', () => {
    expect(deviceTier({ deviceMemory: 1 })).toBe('low');
    expect(deviceTier({ deviceMemory: 2 })).toBe('low');
    expect(deviceTier({ deviceMemory: 4 })).toBe('mid');
    expect(deviceTier({ deviceMemory: 8 })).toBe('high');
    expect(deviceTier({})).toBe('high');
    expect(deviceTier({ deviceMemory: 8 }, 'low')).toBe('low');
  });

  it('gives a low device lighter models, fewer pixels and a redraw every other frame', () => {
    expect(TIERS.low).toEqual({ dpr: 1, shadow: 256, every: 2, light: true });
    expect(TIERS.high).toEqual({ dpr: 2, shadow: 1024, every: 1, light: false });
  });

  it('draws a model with the pixels the screen shows, never more than the cap or than before', () => {
    // A 3x phone showing the map at 0.62: 3 * 0.62 * 1.15 = 2.14, capped at 2 as before.
    expect(modelDpr(3, .62, 2)).toBe(2);
    // A 2x phone at the same scale needs 1.5, not the 2 it had.
    expect(modelDpr(2, .62, 2)).toBe(1.5);
    expect(modelDpr(2, .62, 1)).toBe(1);
    expect(modelDpr(1, 1, 2)).toBe(1);
    expect(modelDpr(1, .4, 2)).toBe(.75);
  });

  it('steps down when frames stay slow: every other frame first, then pixels, never under 1', () => {
    expect(lighter({ every: 1, cap: 2 })).toEqual({ every: 2, cap: 2 });
    expect(lighter({ every: 2, cap: 2 })).toEqual({ every: 2, cap: 1.75 });
    expect(lighter({ every: 2, cap: 1 })).toBeNull();
  });
});
