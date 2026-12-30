import { fakeContext, makeEvent } from './helpers';

jest.mock('../src/services/weather.service', () => ({
  weatherService: { getWeatherData: jest.fn() },
}));

import { deflateSync } from 'zlib';
import { handler } from '../src/index';
import { WeatherResponse } from '../src/models/weather';
import { Canvas, SCENE_HEIGHT, SCENE_WIDTH } from '../src/scene/canvas';
import { Label, decodeForeground, neighborhood } from '../src/scene/foreground';
import { toInkPlanes } from '../src/scene/halftone';
import { SCENE_HEADER_BYTES, renderScene, sceneCondition, sceneLight } from '../src/services/scene.service';
import { weatherService } from '../src/services/weather.service';

const SUNRISE = '2026-12-29T13:29:00.000Z';
const SUNSET = '2026-12-29T23:28:00.000Z';
const NOON = new Date('2026-12-29T18:00:00Z');
const MIDNIGHT = new Date('2026-12-30T06:00:00Z');
const PLANE_BYTES = (SCENE_WIDTH / 8) * SCENE_HEIGHT;

function weather(icon: string, cloudCoverage = 100, moonPhase = 0.5): WeatherResponse {
  return {
    current: { icon, cloudCoverage, condition: 'some weather', sunrise: SUNRISE, sunset: SUNSET },
    daily: [{ moonPhase }],
  } as unknown as WeatherResponse;
}

/** 0 = white, 1 = black, 2 = red. */
function inkAt(scene: Buffer, x: number, y: number): number {
  const at = SCENE_HEADER_BYTES + y * (SCENE_WIDTH / 8) + (x >> 3);
  const bit = 0x80 >> (x & 7);
  if (scene[at] & bit) return 1;
  return scene[at + PLANE_BYTES] & bit ? 2 : 0;
}

/** Share of the pixels in a box that carry this ink. */
function share(scene: Buffer, ink: number, left: number, top: number, right: number, bottom: number): number {
  let count = 0;
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) if (inkAt(scene, x, y) === ink) count++;
  return count / ((right - left) * (bottom - top));
}

describe('choosing the scene', () => {
  it('tells broken cloud from a covered sky by how much cloud there is', () => {
    expect(sceneCondition('cloudy', 40)).toBe('partly');
    expect(sceneCondition('cloudy', 90)).toBe('overcast');
    expect(sceneCondition('thunderstorm', 90)).toBe('storm');
    expect(sceneCondition('clear-night', 0)).toBe('clear');
  });

  it('follows the sun', () => {
    expect(sceneLight(NOON, SUNRISE, SUNSET)).toBe('day');
    expect(sceneLight(new Date('2026-12-29T13:00:00Z'), SUNRISE, SUNSET)).toBe('low-sun');
    expect(sceneLight(new Date('2026-12-29T23:50:00Z'), SUNRISE, SUNSET)).toBe('low-sun');
    expect(sceneLight(MIDNIGHT, SUNRISE, SUNSET)).toBe('night');
    expect(sceneLight(new Date('2026-12-29T09:00:00Z'), SUNRISE, SUNSET)).toBe('night');
  });
});

describe('renderScene', () => {
  it('writes the header and two planes the device expects', () => {
    const scene = renderScene(weather('clear-day', 0), NOON);
    expect(scene.length).toBe(SCENE_HEADER_BYTES + 2 * PLANE_BYTES);
    expect(scene.toString('latin1', 0, 4)).toBe('LDSC');
    expect([...scene.subarray(4, 12)]).toEqual([1, 0, 800 >> 8, 800 & 255, 0, 150, 0, 0]);
  });

  it('never puts both inks on one pixel', () => {
    const scene = renderScene(weather('partly-cloudy-day', 30), new Date('2026-12-29T23:28:00Z'));
    for (let i = 0; i < PLANE_BYTES; i++) {
      expect(scene[SCENE_HEADER_BYTES + i] & scene[SCENE_HEADER_BYTES + PLANE_BYTES + i]).toBe(0);
    }
  });

  it('draws a red sun by day and a pale moon at night', () => {
    expect(share(renderScene(weather('clear-day', 0), NOON), 2, 550, 40, 570, 60)).toBe(1);

    const night = renderScene(weather('clear-night', 0, 0.5), MIDNIGHT);
    expect(share(night, 2, 0, 0, SCENE_WIDTH, SCENE_HEIGHT)).toBe(0);
    expect(share(night, 0, 550, 40, 570, 60)).toBeGreaterThan(0.6);
  });

  it('lights the side of the moon that is lit', () => {
    const firstQuarter = renderScene(weather('clear-night', 0, 0.25), MIDNIGHT);
    expect(share(firstQuarter, 0, 565, 40, 580, 60)).toBeGreaterThan(share(firstQuarter, 0, 540, 40, 555, 60) + 0.3);
    const lastQuarter = renderScene(weather('clear-night', 0, 0.75), MIDNIGHT);
    expect(share(lastQuarter, 0, 540, 40, 555, 60)).toBeGreaterThan(share(lastQuarter, 0, 565, 40, 580, 60) + 0.3);
  });

  it.each([
    ['clear-day', NOON, 0], ['cloudy', NOON, 0], ['rain', NOON, 0], ['snow', NOON, 0], ['fog', NOON, 0],
    ['thunderstorm', NOON, 1], ['clear-night', MIDNIGHT, 1], ['rain', MIDNIGHT, 1], ['snow', MIDNIGHT, 1],
  ])('leaves a quiet background behind the text for %s at %s', (icon, now, white) => {
    const scene = renderScene(weather(icon), now);
    expect(scene[5]).toBe(white);
    // The ink the text is printed in should be nearly absent behind it.
    const textInk = white ? 0 : 1;
    expect(share(scene, textInk, 20, 8, 340, 84)).toBeLessThan(0.08);
    expect(share(scene, textInk, 600, 6, 790, 26)).toBeLessThan(0.08);
  });

  it('covers the ground with snow only when it snows', () => {
    expect(share(renderScene(weather('snow'), NOON), 0, 0, 144, SCENE_WIDTH, SCENE_HEIGHT)).toBe(1);
    expect(share(renderScene(weather('rain'), NOON), 1, 0, 144, SCENE_WIDTH, SCENE_HEIGHT)).toBe(1);
  });

  it('covers a lawn with a path in it, and lies on roofs but not on the walls under them', () => {
    const house = new Uint8Array(SCENE_WIDTH * SCENE_HEIGHT);
    house.fill(Label.Near, 110 * SCENE_WIDTH, 120 * SCENE_WIDTH);    // a distant shape
    house.fill(Label.Black, 120 * SCENE_WIDTH, 130 * SCENE_WIDTH);   // a roof
    house.fill(Label.Near, 130 * SCENE_WIDTH, 140 * SCENE_WIDTH);    // a wall under it
    house.fill(Label.Black, 140 * SCENE_WIDTH);
    for (let y = 140; y < SCENE_HEIGHT; y++) house.fill(Label.White, y * SCENE_WIDTH + 400, y * SCENE_WIDTH + 420);
    const scene = renderScene(weather('snow'), NOON, house);
    expect(share(scene, 0, 0, 110, SCENE_WIDTH, 113)).toBe(1);
    expect(share(scene, 1, 0, 130, SCENE_WIDTH, 133)).toBeGreaterThan(0.2);
    expect(share(scene, 0, 0, 140, SCENE_WIDTH, SCENE_HEIGHT)).toBe(1);
  });

  it('draws the same picture for the same weather and hour', () => {
    const render = () => renderScene(weather('thunderstorm'), NOON);
    expect(render().equals(render())).toBe(true);
  });

  it('draws whichever foreground it is given', () => {
    const wall = new Uint8Array(SCENE_WIDTH * SCENE_HEIGHT);
    wall.fill(Label.Black, 100 * SCENE_WIDTH);
    const scene = renderScene(weather('clear-day', 0), NOON, wall);
    expect(share(scene, 1, 0, 100, SCENE_WIDTH, SCENE_HEIGHT)).toBe(1);
  });
});

describe('foreground layers', () => {
  it('has a neighborhood that leaves most of the sky open and reaches the bottom', () => {
    const sky = neighborhood.filter((label) => label === Label.Sky).length / neighborhood.length;
    expect(sky).toBeGreaterThan(0.6);
    expect(neighborhood.subarray(-SCENE_WIDTH).every((label) => label === Label.Black)).toBe(true);
  });

  it('refuses a layer of the wrong size', () => {
    expect(() => decodeForeground(deflateSync(Buffer.alloc(10)).toString('base64'))).toThrow('10 pixels');
  });
});

describe('toInkPlanes', () => {
  it('keeps white and full tones pure and darkens steadily in between', () => {
    const inked = (tone: number) => {
      const canvas = new Canvas();
      canvas.black.fill(tone);
      return toInkPlanes(canvas).black.reduce((sum, byte) => sum + byte.toString(2).replace(/0/g, '').length, 0)
        / (SCENE_WIDTH * SCENE_HEIGHT);
    };
    const shares = [0, 0.25, 0.5, 0.75, 1].map(inked);
    expect(shares[0]).toBe(0);
    expect(shares[4]).toBe(1);
    for (let n = 1; n < shares.length; n++) expect(shares[n]).toBeGreaterThan(shares[n - 1]);
  });
});

describe('GET /weather/scene', () => {
  const getWeatherData = weatherService.getWeatherData as jest.Mock;

  it('sends the scene as bytes', async () => {
    getWeatherData.mockResolvedValue(weather('rain'));
    const res = await handler(makeEvent('GET', '/weather/scene'), fakeContext);
    expect(res.statusCode).toBe(200);
    expect(res.isBase64Encoded).toBe(true);
    expect(res.headers?.['Content-Type']).toBe('application/octet-stream');
    expect(Buffer.from(res.body, 'base64').length).toBe(30012);
  });

  it('answers 500 when the weather cannot be fetched', async () => {
    getWeatherData.mockRejectedValue(new Error('no weather'));
    const res = await handler(makeEvent('GET', '/weather/scene'), fakeContext);
    expect(res.statusCode).toBe(500);
    expect(JSON.parse(res.body).error).toBe('Failed to draw weather scene');
  });
});
