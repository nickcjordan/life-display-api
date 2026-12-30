import { WeatherResponse } from '../src/models/weather';
import { highlightsFor, moonProgress, nextPrecipitation } from '../src/services/outlook';
import { sceneOptions, sceneStage } from '../src/services/scene.service';

// 3:07 PM on Tuesday 29 December 2026 in America/Chicago.
const NOW = new Date('2026-12-29T21:07:00.000Z');
const TIMES = ['3', '4', '5', '6', '7', '8', '9', '10', '11'].map((h) => `${h}:00 PM`).concat('12:00 AM', '1:00 AM', '2:00 AM');

interface Changes {
  icon?: string; wet?: [from: number, to: number, icon: string, chance?: number]; gust?: number; rainPerHour?: number;
  low?: number; feels?: number; uv?: number; high?: number; tomorrow?: number; temperature?: number;
}

function weather(c: Changes = {}): WeatherResponse {
  const [from, to, wetIcon, chance = 80] = c.wet ?? [0, 0, 'rain'];
  return {
    current: {
      icon: c.icon ?? 'clear-day', condition: 'some weather', cloudCoverage: 0, temperature: c.temperature ?? 60,
      windSpeed: 5, windGust: 8, windDirection: 0, sunrise: '2026-12-29T13:29:00.000Z', sunset: '2026-12-29T23:28:27.000Z',
    },
    hourly: TIMES.map((time, i) => ({
      time, icon: i >= from && i < to ? wetIcon : 'cloudy', precipitationProbability: i >= from && i < to ? chance : 0,
      feelsLike: i === 2 ? c.feels ?? 60 : 58, windGust: i === 5 ? c.gust ?? 10 : 9, rainVolume: c.rainPerHour,
    })),
    overnightLow: c.low ?? 45,
    daily: [
      { high: c.high ?? 60, uvIndex: c.uv ?? 3, moonPhase: 0.75, moonrise: '2026-12-29T05:05:00.000Z', moonset: '2026-12-29T17:20:00.000Z' },
      { high: c.tomorrow ?? 62, sunrise: '2026-12-30T13:29:17.000Z', moonrise: '2026-12-30T06:05:00.000Z', moonset: '2026-12-30T17:57:00.000Z' },
    ],
  } as unknown as WeatherResponse;
}

describe('highlightsFor', () => {
  it.each<[string, Changes, string[]]>([
    ['nothing notable', {}, ['Sunset 5:28 PM']],
    ['rain on its way', { wet: [3, 6, 'rain'] }, ['Rain from 6 PM', 'Sunset 5:28 PM']],
    ['rain that will stop', { icon: 'rain', wet: [0, 4, 'rain'] }, ['Rain until 7 PM', 'Sunset 5:28 PM']],
    ['rain past the forecast', { icon: 'rain', wet: [0, 12, 'rain'] }, ['Rain past 2 AM', 'Sunset 5:28 PM']],
    ['an unlikely shower', { wet: [3, 6, 'rain', 20] }, ['Sunset 5:28 PM']],
    ['storms and gusts', { wet: [2, 4, 'thunderstorm'], gust: 45 }, ['Storms from 5 PM', 'Gusts to 45 mph']],
    ['a freeze and a colder day', { low: 28, tomorrow: 40 }, ['Freeze tonight, 28', '20 colder tomorrow']],
    ['a downpour', { wet: [1, 9, 'rain'], rainPerHour: 5 }, ['Rain from 4 PM', '2.4 in of rain']],
    ['heat', { feels: 106, uv: 10 }, ['Feels like 106 at 5 PM', 'Sunset 5:28 PM']],
    ['a warmer day', { tomorrow: 75 }, ['15 warmer tomorrow', 'Sunset 5:28 PM']],
  ])('says what matters: %s', (_, changes, expected) => {
    expect(highlightsFor(weather(changes), NOW)).toEqual(expected);
  });

  it('warns of strong sun until it is low, and gives the sunrise after dark', () => {
    expect(highlightsFor(weather({ uv: 9 }), new Date('2026-12-29T17:00:00Z'))[0]).toBe('UV 9, very high');
    expect(highlightsFor(weather({ uv: 9 }), new Date('2026-12-30T02:00:00Z'))).toEqual(['Sunrise 7:29 AM']);
  });
});

describe('the scene ahead', () => {
  it('knows when the moon is really up', () => {
    expect(moonProgress(weather(), NOW)).toBeNull();
    expect(moonProgress(weather(), new Date('2026-12-30T04:00:00Z'))).toBeNull();
    expect(moonProgress(weather(), new Date('2026-12-30T12:01:00Z'))).toBeCloseTo(0.5, 1);
  });

  it('puts out the umbrella only for rain that has not started', () => {
    expect(sceneOptions(weather({ wet: [3, 6, 'rain'] }), NOW).umbrella).toBe(true);
    expect(sceneOptions(weather({ icon: 'rain', wet: [0, 6, 'rain'] }), NOW).umbrella).toBe(false);
    expect(sceneOptions(weather({ wet: [3, 6, 'snow'] }), NOW).umbrella).toBe(false);
    expect(nextPrecipitation(weather())).toBeNull();
  });

  it('covers the bushes before a freeze and lights the fire when it is cold', () => {
    const cold = sceneOptions(weather({ low: 30, temperature: 40 }), NOW);
    expect([cold.frostCovers, cold.smoke]).toEqual([true, true]);
    const mild = sceneOptions(weather(), NOW);
    expect([mild.frostCovers, mild.smoke]).toEqual([false, false]);
  });

  it('is a new stage when the umbrella comes out', () => {
    expect(sceneStage(weather({ wet: [3, 6, 'rain'] }), NOW)).not.toBe(sceneStage(weather(), NOW));
  });
});
