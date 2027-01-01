import { describe, expect, it } from 'vitest';
import { boundMapView, browseMapScale, centerMapOn, fitMapScale, standUpright } from './map-view';

import { MAP_ART, TILT_BOX, WORLD as world, WORLD_ORIGIN } from './map-size';
import { PX_PER_METRE } from '@/components/MapWidthRuler';

describe('map size', () => {
  it('is 110 metres from left to right and fully covered by the background picture', () => {
    expect(world.width / PX_PER_METRE).toBe(110);
    // The extra 40 m is on the right of the old 70 m picture.
    expect(MAP_ART.width / PX_PER_METRE).toBe(70);
  });

  it('is 20 metres taller than the picture, 10 m above it and 10 m below', () => {
    expect((world.height - MAP_ART.height) / PX_PER_METRE).toBe(20);
    expect(WORLD_ORIGIN.y / PX_PER_METRE).toBe(10);
    expect(WORLD_ORIGIN.x).toBe(0);
  });
});

describe('map zoom', () => {
  it.each([{ width: 507, height: 790 }, { width: 1280, height: 1800 }])('fits the whole expanded map inside $width × $height', view => {
    const scale = fitMapScale(view, world);
    const position = boundMapView({ x: 0, y: 0, scale }, view, world);
    expect(position.x).toBeGreaterThanOrEqual(0);
    expect(position.y).toBeGreaterThanOrEqual(0);
    expect(position.x + world.width * scale).toBeLessThanOrEqual(view.width + .001);
    expect(position.y + world.height * scale).toBeLessThanOrEqual(view.height + .001);
  });
});

describe('browsing the map by hand', () => {
  it.each([{ width: 507, height: 847 }, { width: 1280, height: 800 }])('shows the map a little larger than the screen at $width × $height', view => {
    const scale = browseMapScale(view, MAP_ART);
    expect(scale).toBeGreaterThan(fitMapScale(view, world));
    // Bigger than the screen in both directions, so dragging reaches every corner.
    expect(world.width * scale).toBeGreaterThan(view.width);
    expect(world.height * scale).toBeGreaterThan(view.height);
  });

  it('never grows past a little more than the screen', () => {
    const view = { width: 507, height: 847 };
    expect(browseMapScale(view, MAP_ART)).toBeLessThanOrEqual(fitMapScale(view, MAP_ART) * 2.2 + 1e-9);
  });

  it('opens on the spot the player stands on', () => {
    const view = { width: 507, height: 847 };
    const scale = browseMapScale(view, MAP_ART);
    const position = centerMapOn(view, world, scale, { x: 616, y: 640 });
    expect(position.x + 616 * scale).toBeCloseTo(view.width / 2, 6);
    expect(position.y + 640 * scale).toBeCloseTo(view.height / 2, 6);
  });

  it('keeps the marked spot on screen when the map cannot centre on it', () => {
    const view = { width: 507, height: 847 };
    const scale = browseMapScale(view, MAP_ART);
    const position = centerMapOn(view, world, scale, { x: 503, y: 1077 });
    expect(position.x + 503 * scale).toBeCloseTo(view.width / 2, 6);
    const screenY = position.y + 1077 * scale;
    expect(screenY).toBeGreaterThan(0);
    expect(screenY).toBeLessThan(view.height);
    expect(position.y).toBeGreaterThanOrEqual(view.height - world.height * scale - 1e-9);
  });

  it('keeps the camera inside the map when the player stands at an edge', () => {
    const view = { width: 507, height: 847 };
    const scale = browseMapScale(view, MAP_ART);
    expect(centerMapOn(view, world, scale, { x: 0, y: 0 })).toEqual({ x: 0, y: 0, scale });
  });
});
describe('no empty area past the map', () => {
  const screens = [{ width: 507, height: 847 }, { width: 390, height: 844 }, { width: 360, height: 640 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }];
  const covers = (v: { x: number; y: number; scale: number }, view: { width: number; height: number }) => {
    expect(v.x).toBeLessThanOrEqual(1e-6);
    expect(v.y).toBeLessThanOrEqual(1e-6);
    expect(v.x + world.width * v.scale).toBeGreaterThanOrEqual(view.width - 1e-6);
    expect(v.y + world.height * v.scale).toBeGreaterThanOrEqual(view.height - 1e-6);
  };

  it.each(screens)('fills the home screen at $width × $height', view => {
    covers(centerMapOn(view, world, browseMapScale(view, MAP_ART), { x: 616, y: 640 }), view);
  });
});

describe('pictures standing on the leaning map', () => {
  it('need no slant correction on the middle column and lean opposite ways on either side', () => {
    expect(standUpright(TILT_BOX, { x: TILT_BOX.width / 2, y: 500 }).shear).toBeCloseTo(0, 9);
    expect(standUpright(TILT_BOX, { x: 255, y: 500 }).shear).toBeGreaterThan(0);
    expect(standUpright(TILT_BOX, { x: TILT_BOX.width - 255, y: 500 }).shear).toBeLessThan(0);
    expect(standUpright(TILT_BOX, { x: 255, y: 500 }).stretch).toBeGreaterThan(1);
  });

  it('keeps the lean centred on the 90 m ground picture when the world is wider', () => {
    expect(TILT_BOX.width / PX_PER_METRE).toBe(90);
    expect(TILT_BOX.height).toBe(world.height);
  });
});
