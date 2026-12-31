import { useEffect, useRef, type RefObject } from 'react';
import { FIGHTERS, startBattle, stepBattle, type Battle, type FighterId } from '@/game/sim/battle';

// How far above its feet each model's health bar floats, in map px: just over its head.
const LIFT: Record<FighterId, number> = { orc: 62, barbarian: 64, golem: 68, dragon: 70, solmara: 70, wraith: 78, reaper: 96 };
const WIDTH = 38;

export type BattleDebug = { readonly state: Battle; start: (seed?: number) => boolean };
declare global { interface Window { __battle?: BattleDebug } }

/** Steps the Fight button's battle and draws a small health bar over each model in it, and a burst where each blow lands. In map space, so panning cannot detach them. */
export function BattleBars({ battle, onOver }: { battle: RefObject<Battle>; /** Told once when a fight is decided. */ onOver?: (winner: 'palace' | 'foe') => void }) {
  const layer = useRef<HTMLDivElement>(null), burst = useRef<HTMLDivElement>(null);
  const over = useRef(onOver);
  useEffect(() => { over.current = onOver; }, [onOver]);
  useEffect(() => {
    let frame = 0, last = performance.now(), blows = battle.current.blows;
    const tick = (now: number) => {
      const b = battle.current;
      const wasOn = b.phase === 'on';
      stepBattle(b, (now - last) / 1000);
      if (wasOn && b.phase === 'over' && b.winner) over.current?.(b.winner);
      last = now;
      const bars = layer.current?.children;
      FIGHTERS.forEach((id, i) => {
        const bar = bars?.[i], f = b.fighters[id];
        if (!(bar instanceof HTMLElement)) return;
        const shown = b.phase !== 'none' && (f.state === 'fight' || f.state === 'leave' || (f.state === 'home' && !f.home));
        bar.style.display = shown ? 'block' : 'none';
        if (!shown) return;
        bar.style.transform = `translate3d(${f.x - WIDTH / 2}px, ${f.y - f.rise - LIFT[id]}px, 0)`;
        const fill = bar.firstElementChild;
        if (fill instanceof HTMLElement) fill.style.width = `${f.hp / f.max * 100}%`;
        bar.dataset['health'] = String(Math.round(f.hp));
      });
      if (b.blows !== blows) {
        blows = b.blows;
        const spark = burst.current;
        if (spark) {
          spark.style.left = `${b.blow.x}px`; spark.style.top = `${b.blow.y - 30}px`;
          spark.animate([
            { opacity: 1, transform: 'translate(-50%, -50%) scale(.3) rotate(0deg)' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(.85) rotate(18deg)', offset: .35 },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(1.1) rotate(26deg)' },
          ], { duration: 380, easing: 'ease-out' });
        }
      }
      if (layer.current) { layer.current.dataset['phase'] = b.phase; layer.current.dataset['winner'] = b.winner ?? ''; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    if (import.meta.env.DEV) window.__battle = { state: battle.current, start: seed => startBattle(battle.current, seed ?? Date.now()) };
    return () => { cancelAnimationFrame(frame); if (import.meta.env.DEV) delete window.__battle; };
  }, [battle]);
  return <>
    <div ref={layer} data-testid="battle-bars" aria-hidden className="pointer-events-none absolute top-0 left-0" style={{ zIndex: 6000 }}>
      {FIGHTERS.map(id => (
        <div key={id} data-testid={`health-${id}`} className="battle-bar" data-side={id === 'wraith' || id === 'reaper' ? 'foe' : 'palace'} style={{ width: WIDTH, display: 'none' }}>
          <span className="battle-bar-fill" />
        </div>
      ))}
    </div>
    <div ref={burst} className="orc-impact" aria-hidden="true" style={{ zIndex: 6001 }}>
      <svg viewBox="-50 -50 100 100" width="64" height="64">
        <polygon points="0,-46 9,-16 34,-34 18,-7 48,0 18,8 32,36 8,17 0,46 -9,17 -33,34 -18,7 -48,0 -18,-8 -34,-33 -9,-16" fill="#fff3b0" stroke="#f59e0b" strokeWidth="4" strokeLinejoin="round" />
        <circle r="11" fill="#ffffff" />
      </svg>
    </div>
  </>;
}
