export type MapView = { x: number; y: number; scale: number };
export type ViewSize = { width: number; height: number };

export function fitMapScale(view: ViewSize, world: ViewSize) {
  return Math.min(view.width / world.width, view.height / world.height);
}

/**
 * The one scale the home map is shown at: a little more than the map needs to fill the
 * screen, so the surroundings are visible and the whole map is reached by dragging.
 * There is no zoom path, so this stays clamped near the screen size.
 */
export function browseMapScale(view: ViewSize, world: ViewSize) {
  const fit = fitMapScale(view, world);
  const cover = Math.max(view.width / world.width, view.height / world.height);
  // Never below cover: a tall narrow phone must not show an empty strip above or below the map.
  return Math.max(cover, Math.min(Math.max(cover * 1.05, fit), fit * 2.2));
}

/** Camera offset that puts a world point in the middle of the screen, kept inside the map. */
export function centerMapOn(view: ViewSize, world: ViewSize, scale: number, point: { x: number; y: number }): MapView {
  return boundMapView({ x: view.width / 2 - point.x * scale, y: view.height / 2 - point.y * scale, scale }, view, world);
}

export function boundMapView(position: MapView, view: ViewSize, world: ViewSize): MapView {
  const bound = (offset: number, viewport: number, extent: number) =>
    extent <= viewport ? (viewport - extent) / 2 : Math.max(viewport - extent, Math.min(0, offset));
  return {
    ...position,
    x: bound(position.x, view.width, world.width * position.scale),
    y: bound(position.y, view.height, world.height * position.scale),
  };
}

/** The home map is seen from above, leaning back by this much, as if from a low-flying camera. */
export const OVERVIEW_TILT = { degrees: 25, perspective: 2600 };

/**
 * A flat picture lying on the leaning map looks squashed and, away from the middle column, slanted.
 * This returns the 2D matrix (CSS `matrix(1, 0, shear, stretch, 0, 0)`, origin at `foot`) that undoes
 * the lean locally, so the picture stands straight on screen at the size the map has at its foot.
 */
export function standUpright(tiltBox: { width: number; height: number }, foot: { x: number; y: number }, tilt = OVERVIEW_TILT) {
  const angle = tilt.degrees * Math.PI / 180, p = tilt.perspective;
  const u = foot.x - tiltBox.width / 2, v = foot.y - tiltBox.height / 2;
  const s = p / (p - v * Math.sin(angle));
  const ds = s * s * Math.sin(angle) / p;
  const down = Math.cos(angle) * (s + v * ds);
  return { shear: -(u * ds) / down, stretch: s / down };
}
