// How much drawing work the map's models get, picked from the device and lowered while play runs slow.
// Why: the seven models each draw in a canvas of their own, and a 1-2 GB phone cannot draw them all at full detail.
export type Tier = 'low' | 'mid' | 'high';
export type Device = { deviceMemory?: number | undefined };

/** Up to 2 GB of memory is a low device, up to 4 GB a middle one. A browser that does not tell (iPhone) starts high and is watched. */
export function deviceTier(device: Device, forced?: string | null): Tier {
  if (forced === 'low' || forced === 'mid' || forced === 'high') return forced;
  const memory = device.deviceMemory;
  if (memory === undefined) return 'high';
  return memory <= 2 ? 'low' : memory <= 4 ? 'mid' : 'high';
}

/** Per tier: the most canvas pixels per map px, the largest shadow map, every how many frames a model is redrawn, and whether the lighter models load. */
export const TIERS = {
  low: { dpr: 1, shadow: 256, every: 2, light: true },
  mid: { dpr: 1.5, shadow: 512, every: 1, light: false },
  high: { dpr: 2, shadow: 1024, every: 1, light: false },
} as const satisfies Record<Tier, { dpr: number; shadow: number; every: number; light: boolean }>;

// The lean stretches the map's near edge a little past its scale.
const LEAN_ROOM = 1.15;
/**
 * Canvas pixels per map px for a model: what the screen can show of it at the map's scale, never more than
 * the tier's cap or than before (the screen's own ratio, 1 to 2). Steps of a quarter, so a small resize keeps the canvas.
 */
export function modelDpr(pixelRatio: number, mapScale: number, cap: number): number {
  const shown = Math.ceil(pixelRatio * mapScale * LEAN_ROOM * 4) / 4;
  return Math.max(.75, Math.min(cap, Math.min(2, Math.max(1, pixelRatio)), shown));
}

export type Load = { every: number; cap: number };
/** The next lighter setting when frames stay slow: first the models are redrawn every other frame, then they lose pixels, down to 1 per map px. */
export function lighter(load: Load): Load | null {
  if (load.every < 2) return { ...load, every: 2 };
  if (load.cap > 1) return { ...load, cap: Math.max(1, load.cap - .25) };
  return null;
}

/** A stretch of frames averaging longer than this (under about 38 a second) is slow. */
export const SLOW_FRAME_MS = 26;
const WINDOW_FRAMES = 120, SLOW_WINDOWS = 2, SETTLE_MS = 8000, HIDDEN_EVERY = 6;

const browser = typeof window !== 'undefined';
export const TIER: Tier = browser
  ? deviceTier({ deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory }, new URLSearchParams(window.location.search).get('quality'))
  : 'high';
const tier = TIERS[TIER];

/** The model file to load: the lighter copy on a low device. */
export const modelUrl = (full: string, light: string) => tier.light ? light : full;
/** A shadow map no larger than the tier allows. */
export const shadowMap = (authored: number): [number, number] => { const size = Math.min(authored, tier.shadow); return [size, size]; };

const state = { scale: 1, cap: tier.dpr as number, every: tier.every as number, hidden: false, frame: 0 };
const listeners = new Set<() => void>();
const changed = () => { for (const listener of listeners) listener(); };

export const subscribeQuality = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const currentDpr = () => modelDpr(browser ? window.devicePixelRatio || 1 : 1, state.scale, state.cap);
/** The scale the map is shown at, so the models are drawn with the pixels the screen shows and no more. */
export function setMapScale(scale: number) { if (scale > 0 && scale !== state.scale) { state.scale = scale; changed(); } }
/** True while a full page covers the map: the models are then redrawn only now and then. */
export function setMapHidden(hidden: boolean) { state.hidden = hidden; }
/** Whether the model in `slot` is redrawn this frame; slots take turns, so a skipped frame is shared out. */
export const drawsNow = (slot: number) => (state.frame + slot) % (state.hidden ? HIDDEN_EVERY : state.every) === 0;

/** Counts frames for drawsNow and, when they stay slow, steps to a lighter setting. Returns its stop. */
export function watchFrames(): () => void {
  let id = 0, last = performance.now(), from = last, frames = 0, slow = 0;
  const settled = last + SETTLE_MS;
  const tick = (now: number) => {
    state.frame++;
    const gap = now - last;
    last = now;
    // A pause (another tab, a dialog) or the loading at the start says nothing about the device.
    if (gap > 1000 || document.hidden || now < settled) { from = now; frames = 0; }
    else if (++frames >= WINDOW_FRAMES) {
      slow = (now - from) / frames > SLOW_FRAME_MS ? slow + 1 : 0;
      from = now; frames = 0;
      if (slow >= SLOW_WINDOWS) {
        slow = 0;
        const next = lighter({ every: state.every, cap: state.cap });
        if (next) { state.every = next.every; state.cap = next.cap; changed(); }
      }
    }
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}
