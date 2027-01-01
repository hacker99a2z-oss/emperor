import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { TabBar } from "./TabBar";
import { ReferPage } from "./ReferPage";
import { TaskPage } from "./TaskPage";
import { WithdrawPage } from "./WithdrawPage";
import { TelegramProfile } from "./TelegramProfile";
import { PlayerAccount } from "./PlayerAccount";
import { MAP_ART, TILT_BOX, WORLD, WORLD_ORIGIN } from "@/game/map-size";
import { MapWidthRuler } from "@/components/MapWidthRuler";
import { FightBoard } from "@/components/FightBoard";
import kingdomScene from "@/assets/castle-kingdom-wide.webp.asset.json";
import battleRoad from "@/assets/battle-road.webp.asset.json";
import { createBattle, startBattle, FOE_POST, FOES } from '@/game/sim/battle';
import { BattleBars } from '@/components/BattleBars';
import { FightReward } from '@/components/FightReward';
import { loadAdsgram } from '@/game/adsgram';
import { TransformWrapper, TransformComponent, type ReactZoomPanPinchRef } from 'react-zoom-pan-pinch';
import { browseMapScale, centerMapOn, OVERVIEW_TILT } from '@/game/map-view';
import { save } from '@/game/player-sync';
import { setMapHidden, setMapScale, watchFrames } from '@/game/quality';
const OrcWarrior = lazy(() => import('./OrcWarrior').then(m => ({ default: m.OrcWarrior })));
const OrcBarbarian = lazy(() => import('./OrcBarbarian').then(m => ({ default: m.OrcBarbarian })));
const GolemWarrior = lazy(() => import('./GolemWarrior').then(m => ({ default: m.GolemWarrior })));
const FireDragonCharacter = lazy(() => import('./FireDragonCharacter').then(m => ({ default: m.FireDragonCharacter })));
const ShadowWraith = lazy(() => import('./ShadowWraith').then(m => ({ default: m.ShadowWraith })));
const WingedReaper = lazy(() => import('./WingedReaper').then(m => ({ default: m.WingedReaper })));
const SolmaraFigure = lazy(() => import('./SolmaraFigure').then(m => ({ default: m.SolmaraFigure })));

// Map world size in px; the map is shown at one fixed scale, a little larger than the screen.
const WORLD_WIDTH = WORLD.width;
const WORLD_HEIGHT = WORLD.height;

// The picture's world box: it starts `spill` px outside the world's top-left corner, like the ground.
const KINGDOM_SCENE = { spill: 400, width: 2960, height: 2084 };
// The battleground overlay's box in world px: the kingdom picture's crop (1430,700)-(2960,1720) less its spill.
const BATTLE_ROAD = { x: 1030, y: 300, width: 1530, height: 1020 };

/** The last blow is seen landing before the reward covers the map. */
const REWARD_DELAY_MS = 900;

/** The palace: where the home view opens. */
const HOME_FOCUS = { x: 1022 + WORLD_ORIGIN.x, y: 360 + WORLD_ORIGIN.y };

export function GameMap() {
  const viewRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<ReactZoomPanPinchRef>(null);
  // The map cannot be zoomed: one fixed scale, a little larger than the screen, so the
  // whole map is reached by dragging it around.
  const [browse, setBrowse] = useState(1);
  // The Fight button's battle: the five palace models against the two on the battleground.
  const battle = useRef(createBattle());
  // Home: a close view from above with a slight lean, opened on the palace; the rest is reached by dragging.
  const homeView = useCallback(() => {
    const view = viewRef.current;
    if (!view) return null;
    const size = { width: view.clientWidth, height: view.clientHeight };
    // The scale still comes from the old 70 m picture, so widening the world never resizes the models.
    return centerMapOn(size, WORLD, browseMapScale(size, MAP_ART), HOME_FOCUS);
  }, []);
  const [reward, setReward] = useState<'palace' | 'foe' | null>(null);
  const rewardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fightOver = useCallback((winner: 'palace' | 'foe') => {
    if (rewardTimer.current) clearTimeout(rewardTimer.current);
    rewardTimer.current = setTimeout(() => setReward(winner), REWARD_DELAY_MS);
  }, []);
  useEffect(() => () => { if (rewardTimer.current) clearTimeout(rewardTimer.current); }, []);
  const fight = () => {
    // The last fight's reward is still about to show.
    if (reward) return;
    if (!startBattle(battle.current, Date.now())) return;
    save('/fight/start');
    // Fetched while they fight, so the Double button's ad opens without a wait; a failure is retried on that tap.
    void loadAdsgram().catch(() => {});
    // The battleground is off screen from the board, so the view slides over to where they will meet.
    const api = zoomRef.current, view = viewRef.current;
    if (!api || !view) return;
    // They meet where the battleground's two wait.
    const spot = { x: FOES.reduce((sum, id) => sum + FOE_POST[id].x, 0) / FOES.length - 40, y: FOES.reduce((sum, id) => sum + FOE_POST[id].y, 0) / FOES.length - 40 };
    const to = centerMapOn({ width: view.clientWidth, height: view.clientHeight }, WORLD, api.state.scale,
      { x: spot.x + WORLD_ORIGIN.x, y: spot.y + WORLD_ORIGIN.y });
    void api.setTransform(to.x, to.y, to.scale, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1600, 'easeInOutCubic');
  };
  const [tab, setTab] = useState<"refer" | "home" | "task" | "withdraw">("home");
  // Refer, Task and Withdraw are full-screen pages: the map and the profile plank step aside while one is open.
  const fullPage = tab !== "home";
  // A full page covers the map, so its models are redrawn only now and then; their rules keep running.
  useEffect(() => { setMapHidden(fullPage); }, [fullPage]);
  useEffect(watchFrames, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const resize = () => {
      const home = homeView();
      if (!home) return;
      setBrowse(home.scale);
      setMapScale(home.scale);
      void zoomRef.current?.setTransform(home.x, home.y, home.scale, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(view);
    return () => observer.disconnect();
  }, [homeView]);

  return (
    <div
      ref={viewRef}
      data-testid="game-map"
      className="fixed inset-0 cursor-grab touch-none overflow-hidden bg-background select-none active:cursor-grabbing"
    >
      <div className="absolute inset-0" data-testid="map-camera">
      <TransformWrapper
        ref={zoomRef}
        initialScale={1}
        minScale={browse}
        maxScale={browse}
        centerZoomedOut
        disablePadding
        wheel={{ disabled: true }}
        panning={{ excluded: ['button'] }}
        pinch={{ disabled: true }}
        doubleClick={{ disabled: true }}
      >
      <TransformComponent wrapperClass="map-zoom-viewport" contentClass="map-zoom-content">
      <div
        data-testid="map-world"
        className="relative shrink-0"
        // --map-inv undoes the map's scale for small labels that must stay readable at any screen size.
        style={{
          width: WORLD_WIDTH, height: WORLD_HEIGHT, '--map-inv': 1 / browse,
          // Seen from above with a slight lean.
          transform: `perspective(${OVERVIEW_TILT.perspective}px) rotateX(${OVERVIEW_TILT.degrees}deg)`,
          // Lean about the ground picture's own centre, not the wider world's, so the castle stays upright.
          transformOrigin: `${TILT_BOX.width / 2}px ${TILT_BOX.height / 2}px`,
        } as React.CSSProperties}
        onMouseDownCapture={event => {
          if (event.target instanceof Element && event.target.closest('button, [data-map-control]')) event.stopPropagation();
        }}
        onTouchStartCapture={event => {
          if (event.target instanceof Element && event.target.closest('button, [data-map-control]')) event.stopPropagation();
        }}
      >
        {/* The owner's whole castle picture lies on the ground; right of its boundary wall an empty lawn (kept free for what he adds next) and the sky and waterfalls run on to the right edge; below the wall's trees the lawn runs to the bottom edge. */}
        <img data-testid="kingdom-scene" src={kingdomScene.url} alt="" draggable={false} decoding="async"
          className="pointer-events-none absolute max-w-none select-none"
          style={{ left: -KINGDOM_SCENE.spill, top: -KINGDOM_SCENE.spill, width: KINGDOM_SCENE.width, height: KINGDOM_SCENE.height }} />
        {/* The owner-marked battleground: a dirt road from the map's right edge that joins the stone road's end. Painted over a crop of the kingdom picture, so it keeps that crop's world placement. */}
        <img data-testid="battle-road" src={battleRoad.url} alt="" draggable={false} decoding="async"
          className="pointer-events-none absolute max-w-none select-none"
          style={{ left: BATTLE_ROAD.x, top: BATTLE_ROAD.y, width: BATTLE_ROAD.width, height: BATTLE_ROAD.height }} />
        <FightBoard onFight={fight} />
        <MapWidthRuler width={WORLD_WIDTH} y={WORLD_HEIGHT / 2} />
        {/* Everything placed in the old picture's coordinates sits in this layer, offset by the added top strip. */}
        <div data-testid="map-art-layer" className="absolute" style={{ left: WORLD_ORIGIN.x, top: WORLD_ORIGIN.y, width: MAP_ART.width, height: MAP_ART.height }}>
        <Suspense fallback={null}><OrcWarrior enemyPresent={false} battle={battle} /></Suspense>
        <Suspense fallback={null}><OrcBarbarian enemyPresent={false} battle={battle} /></Suspense>
        <Suspense fallback={null}><GolemWarrior battle={battle} /></Suspense>
        <Suspense fallback={null}><FireDragonCharacter battle={battle} /></Suspense>
        <Suspense fallback={null}><ShadowWraith battle={battle} /></Suspense>
        <Suspense fallback={null}><WingedReaper battle={battle} /></Suspense>
        <Suspense fallback={null}><SolmaraFigure battle={battle} />
        <BattleBars battle={battle} onOver={fightOver} /></Suspense>
        </div>
      </div>
      </TransformComponent>
      </TransformWrapper>
      </div>
      {!fullPage && <TelegramProfile />}
      {/* The account stays mounted on every tab so saving carries on. */}
      <PlayerAccount />
      {tab === "refer" && <ReferPage />}
      {tab === "task" && <TaskPage />}
      {tab === "withdraw" && <WithdrawPage />}
      <TabBar onTabChange={setTab} />
      {/* A fight that ends while another tab is open keeps its reward until the player is back on the map. */}
      {reward && !fullPage && <FightReward won={reward === 'palace'} onClose={() => setReward(null)} />}
    </div>
  );
}
