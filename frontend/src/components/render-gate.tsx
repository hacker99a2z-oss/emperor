import { useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { currentDpr, drawsNow, subscribeQuality } from '@/game/quality';

const seen = new WeakMap<Element, boolean>();
let slots = 0;
// The first frames with the model are drawn wherever it is, so its shaders and textures are ready before it is dragged into view.
const WARM_FRAMES = 3;

/** False while a model's box is off the screen. */
export const isSeen = (element: Element) => seen.get(element) !== false;

/** Canvas pixels per map px for a model's canvas; follows the map's scale and the device. */
export const useModelDpr = () => useSyncExternalStore(subscribeQuality, currentDpr, () => 1);

/**
 * Put inside a model's Canvas: it takes over the drawing, so a model off the screen is not drawn at all and a slow
 * device draws each model every other frame. The model's own stepping is untouched and runs every frame.
 */
export function RenderGate({ wrapper }: { wrapper: RefObject<HTMLDivElement | null> }) {
  const slot = useMemo(() => slots++, []);
  const warm = useRef(0);
  useEffect(() => {
    const element = wrapper.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => { for (const entry of entries) seen.set(element, entry.isIntersecting); });
    observer.observe(element);
    return () => { observer.disconnect(); seen.delete(element); };
  }, [wrapper]);
  useFrame(({ gl, scene, camera }) => {
    const element = wrapper.current;
    if (!element) return;
    if (warm.current < WARM_FRAMES) { if (element.dataset['sceneReady']) warm.current++; gl.render(scene, camera); return; }
    if (isSeen(element) && drawsNow(slot)) gl.render(scene, camera);
  }, 1);
  return null;
}
