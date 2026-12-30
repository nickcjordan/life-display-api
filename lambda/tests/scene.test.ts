import { fakeContext, makeEvent } from './helpers';

jest.mock('../src/services/weather.service', () => ({
  weatherService: { getWeatherData: jest.fn() },
}));

import { deflateSync } from 'zlib';
import { handler } from '../src/index';
import { WeatherResponse } from '../src/models/weather';
import { Canvas, SCENE_HEIGHT, SCENE_WIDTH } from '../src/scene/canvas';
import { Label, decodeForeground, home } from '../src/scene/foreground';
import { toInkPlanes } from '../src/scene/halftone';
import { discFor } from '../src/scene/scene';
import {
  SCENE_HEADER_BYTES, precipitationIntensity, renderScene, sceneCondition, sceneLight, seasonOf, windAcross,
} from '../src/services/scene.service';
import { weatherService } from '../src/services/weather.service';

const SUNRISE = '2026-12-29T13:29:00.000Z';
const SUNSET = '2026-12-29T23:28:00.000Z';
const NOON = new Date('2026-12-29T18:00:00Z');
const MIDNIGHT = new Date('2026-12-30T06:00:00Z');
const PLANE_BYTES = (SCENE_WIDTH / 8) * SCENE_HEIGHT;

function weather(icon: string, cloudCoverage = 100, moonPhase = 0.5, current = {}): WeatherResponse {
  return {
    current: {
      icon, cloudCoverage, temperature: 60, condition: 'some weather', windSpeed: 0, windDirection: 0, sunrise: SUNRISE, sunset: SUNSET, ...current,
    },
    overnightLow: 50,
    hourly: [],
    daily: [{ moonPhase, moonrise: '2026-12-29T23:28:00.000Z', moonset: '2026-12-30T13:29:00.000Z' }],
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

/** A box well inside the sun or moon. */
function discBox(light: 'day' | 'night', now: Date): [number, number, number, number] {
  const { x, y } = discFor({ light, progress: sceneLight(now, SUNRISE, SUNSET).progress });
  return [Math.round(x) - 12, Math.round(y) - 12, Math.round(x) + 12, Math.round(y) + 12];
}

describe('choosing the scene', () => {
  it('tells broken cloud from a covered sky by how much cloud there is', () => {
    expect(sceneCondition('cloudy', 40)).toBe('partly');
    expect(sceneCondition('cloudy', 90)).toBe('overcast');
    expect(sceneCondition('thunderstorm', 90)).toBe('storm');
    expect(sceneCondition('clear-night', 0)).toBe('clear');
  });

  it('follows the sun', () => {
    const at = (time: string) => sceneLight(new Date(`2026-12-${time}Z`), SUNRISE, SUNSET);
    expect(at('29T18:28:30').light).toBe('day');
    expect(at('29T18:28:30').progress).toBeCloseTo(0.5, 2);
    expect(at('29T13:29:00')).toEqual({ light: 'sunrise', progress: 0.5 });
    expect(at('29T23:28:00')).toEqual({ light: 'sunset', progress: 0.5 });
    expect(at('30T06:28:30').light).toBe('night');
    expect(at('30T06:28:30').progress).toBeCloseTo(0.5, 2);
    // Before dawn, the times are already those of the day ahead.
    expect(at('29T12:30:00').light).toBe('night');
    expect(at('29T12:30:00').progress).toBeGreaterThan(0.9);
  });

  it('moves the sun from left to right, highest at midday', () => {
    const morning = discFor({ light: 'day', progress: 0.1 });
    const midday = discFor({ light: 'day', progress: 0.5 });
    const afternoon = discFor({ light: 'day', progress: 0.9 });
    expect(discFor({ light: 'sunrise', progress: 0.5 }).x).toBeLessThan(morning.x);
    expect(morning.x).toBeLessThan(midday.x);
    expect(midday.x).toBeLessThan(afternoon.x);
    expect(afternoon.x).toBeLessThan(discFor({ light: 'sunset', progress: 0.5 }).x);
    expect(midday.y).toBeLessThan(Math.min(morning.y, afternoon.y));
  });

  it('reads how hard it is raining from the description', () => {
    const levels = ['drizzle', 'light rain', 'moderate rain', 'heavy intensity rain'].map(precipitationIntensity);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(new Set(levels).size).toBe(4);
  });

  it('blows a west wind to the left, since the picture faces south', () => {
    expect(windAcross(20, 270)).toBeCloseTo(-20);
    expect(windAcross(20, 90)).toBeCloseTo(20);
    expect(windAcross(20, 180)).toBeCloseTo(0);
  });

  it('knows the seasons', () => {
    expect([1, 4, 7, 10, 12].map(seasonOf)).toEqual(['winter', 'spring', 'summer', 'autumn', 'winter']);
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
    expect(share(renderScene(weather('clear-day', 0), NOON), 2, ...discBox('day', NOON))).toBe(1);

    const night = renderScene(weather('clear-night', 0, 0.5), MIDNIGHT);
    expect(share(night, 2, 300, 0, SCENE_WIDTH, 110)).toBe(0);
    expect(share(night, 0, ...discBox('night', MIDNIGHT))).toBeGreaterThan(0.6);
  });

  it('lights the side of the moon that is lit', () => {
    const firstQuarter = renderScene(weather('clear-night', 0, 0.25), MIDNIGHT);
    const [left, top, right, bottom] = discBox('night', MIDNIGHT);
    const middle = (left + right) / 2;
    expect(share(firstQuarter, 0, middle + 3, top, right, bottom))
      .toBeGreaterThan(share(firstQuarter, 0, left, top, middle - 3, bottom) + 0.3);
    const lastQuarter = renderScene(weather('clear-night', 0, 0.75), MIDNIGHT);
    expect(share(lastQuarter, 0, left, top, middle - 3, bottom))
      .toBeGreaterThan(share(lastQuarter, 0, middle + 3, top, right, bottom) + 0.3);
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
    expect(share(renderScene(weather('rain'), NOON), 1, 0, 144, 500, SCENE_HEIGHT)).toBeGreaterThan(0.7);
  });

  it('lights the windows after dark and leaves only a few on late at night', () => {
    const windows = new Uint8Array(SCENE_WIDTH * SCENE_HEIGHT).fill(Label.Black);
    windows.fill(Label.Window, 120 * SCENE_WIDTH, 130 * SCENE_WIDTH);
    windows.fill(Label.LateWindow, 130 * SCENE_WIDTH, 140 * SCENE_WIDTH);
    const lit = (time: string) => {
      const scene = renderScene(weather('cloudy'), new Date(time), windows);
      return [share(scene, 0, 0, 120, SCENE_WIDTH, 130), share(scene, 0, 0, 130, SCENE_WIDTH, 140)];
    };
    expect(lit('2026-12-29T18:00:00Z')).toEqual([0, 0]);      // noon
    expect(lit('2026-12-30T01:00:00Z')).toEqual([1, 1]);      // 7 PM
    expect(lit('2026-12-30T07:00:00Z')).toEqual([0, 1]);      // 1 AM
  });

  it('flies the flag to the side the wind blows to, and lets it hang in a calm', () => {
    const redBeside = (windSpeed: number, windDirection: number) => {
      const scene = renderScene(weather('cloudy', 100, 0.5, { windSpeed, windDirection }), NOON);
      return { left: share(scene, 2, 200, 92, 230, 112), right: share(scene, 2, 236, 92, 266, 112) };
    };
    const west = redBeside(25, 270);
    const east = redBeside(25, 90);
    expect(west.left).toBeGreaterThan(west.right + 0.15);
    expect(east.right).toBeGreaterThan(east.left + 0.15);
    expect(redBeside(0, 90).right).toBeLessThan(east.right / 2);
  });

  it('keeps the whole outline of the flag, close under the text', () => {
    const scene = renderScene(weather('clear-day', 0, 0.5, { windSpeed: 25, windDirection: 90 }), NOON);
    for (let x = 236; x < 268; x++) expect(share(scene, 1, x, 84, x + 1, 94)).toBeGreaterThan(0);
  });

  it('keeps the sun and moon clear of the line at the top right', () => {
    for (const light of ['day', 'night'] as const) {
      for (let progress = 0; progress <= 1; progress += 0.1) {
        const { y, radius } = discFor({ light, progress });
        expect(y - radius).toBeGreaterThan(25);
      }
    }
  });

  it('draws bare trees in winter and turning ones in autumn', () => {
    const crown = [345, 40, 450, 95] as const;
    const at = (day: string) => renderScene(
      weather('cloudy', 100, 0.5, { sunrise: `${day}T12:00:00Z`, sunset: `${day}T23:30:00Z` }), new Date(`${day}T18:00:00Z`));
    expect(share(at('2026-07-15'), 1, ...crown)).toBeGreaterThan(0.75);
    expect(share(at('2027-01-15'), 1, ...crown)).toBeLessThan(0.6);
    expect(share(at('2026-10-20'), 2, ...crown)).toBeGreaterThan(0.2);
    expect(share(at('2026-07-15'), 2, ...crown)).toBeLessThan(0.05);
  });

  it('strings lights along the eaves on December evenings only', () => {
    const redAtEaves = (time: string) => share(renderScene(weather('cloudy'), new Date(time)), 2, 441, 112, 651, 117);
    expect(redAtEaves('2026-12-30T01:00:00Z')).toBeGreaterThan(0);
    expect(redAtEaves('2027-01-30T01:00:00Z')).toBe(0);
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
  it('has a home that leaves most of the sky open and reaches the bottom', () => {
    const sky = home.filter((label) => label === Label.Sky).length / home.length;
    expect(sky).toBeGreaterThan(0.55);
    expect(home.subarray(-SCENE_WIDTH).every((label) => label === Label.Black || label === Label.White)).toBe(true);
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
