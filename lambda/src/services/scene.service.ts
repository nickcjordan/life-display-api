import { WeatherResponse } from '../models/weather';
import { Canvas, SCENE_HEIGHT, SCENE_WIDTH } from '../scene/canvas';
import { Foreground, Season, Windows, home } from '../scene/foreground';
import { toInkPlanes } from '../scene/halftone';
import { freezeAhead, localHour, moonProgress, nextPrecipitation } from './outlook';
import { Condition, Light, SceneOptions, clearForText, drawScene } from '../scene/scene';

/** The sun counts as low from this long before to this long after it rises or sets. */
const LOW_SUN_MS = 35 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Most windows are dark from 11 PM until 5 AM. */
const LIGHTS_OUT_HOUR = 23;
const LIGHTS_ON_HOUR = 5;
/** People light the fire at or below this temperature. */
const COLD = 45;
const TIMEZONE = process.env.TIMEZONE || 'America/Chicago';
/** At or above this share of cloud the sky is drawn as covered, below it as broken cloud. */
const OVERCAST_FROM = 60;
/** Where the firmware's "As of" line at the top right can start. */
const CORNER_LEFT = 590;

export const SCENE_FORMAT_VERSION = 1;
export const SCENE_HEADER_BYTES = 12;
const FLAG_WHITE_TEXT = 0x01;

export function sceneCondition(icon: string, cloudCoverage: number): Condition {
  switch (icon) {
    case 'clear-day':
    case 'clear-night': return 'clear';
    case 'partly-cloudy-day':
    case 'partly-cloudy-night': return 'partly';
    case 'rain': return 'rain';
    case 'thunderstorm': return 'storm';
    case 'snow': return 'snow';
    case 'fog': return 'fog';
    default: return cloudCoverage >= OVERCAST_FROM ? 'overcast' : 'partly';
  }
}

/** Which light it is and how far through it, from 0 to 1. The times are those of the current day. */
export function sceneLight(now: Date, sunrise: string, sunset: string): { light: Light; progress: number } {
  const time = now.getTime();
  const rise = Date.parse(sunrise);
  const set = Date.parse(sunset);
  const through = (from: number, to: number) => Math.min(Math.max((time - from) / (to - from), 0), 1);
  if (Math.abs(time - rise) <= LOW_SUN_MS) return { light: 'sunrise', progress: through(rise - LOW_SUN_MS, rise + LOW_SUN_MS) };
  if (Math.abs(time - set) <= LOW_SUN_MS) return { light: 'sunset', progress: through(set - LOW_SUN_MS, set + LOW_SUN_MS) };
  if (time > rise && time < set) return { light: 'day', progress: through(rise + LOW_SUN_MS, set - LOW_SUN_MS) };
  return time > set
    ? { light: 'night', progress: through(set, rise + DAY_MS) }
    : { light: 'night', progress: through(set - DAY_MS, rise) };
}

/** How hard it rains or snows, from the wording of the weather service's description. */
export function precipitationIntensity(description: string): number {
  if (/heavy|extreme|ragged|torrential/i.test(description)) return 1;
  if (/light|drizzle/i.test(description)) return /drizzle/i.test(description) ? 0.1 : 0.3;
  return 0.6;
}

/** The part of the wind that blows across a picture facing south: positive is to the right, the west. */
export function windAcross(speed: number, fromDegrees: number): number {
  return speed * Math.sin((fromDegrees * Math.PI) / 180);
}

export function seasonOf(month: number): Season {
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 4) return 'spring';
  return month <= 9 ? 'summer' : 'autumn';
}

function windowsAt(light: Light, progress: number, hour: number): Windows {
  const dark = light === 'night' || (light === 'sunset' && progress >= 0.5) || (light === 'sunrise' && progress < 0.5);
  if (!dark) return 'dark';
  return hour >= LIGHTS_OUT_HOUR || hour < LIGHTS_ON_HOUR ? 'late' : 'lit';
}

function localMonth(now: Date): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, month: 'numeric' }).format(now));
}

/** Everything the scene shows for this weather at this moment. */
export function sceneOptions(weather: WeatherResponse, now: Date, foreground: Foreground = home): SceneOptions {
  const { icon, cloudCoverage, condition: description, temperature, sunrise, sunset, windSpeed, windDirection } = weather.current;
  const { light, progress } = sceneLight(now, sunrise, sunset);
  const month = localMonth(now);
  const condition = sceneCondition(icon, cloudCoverage);
  const moon = moonProgress(weather, now);
  const precipitation = nextPrecipitation(weather);
  return {
    condition,
    light,
    progress: light === 'night' ? moon ?? progress : progress,
    moonUp: moon !== null,
    moonPhase: weather.daily[0]?.moonPhase ?? 0.5,
    intensity: precipitationIntensity(description),
    wind: windAcross(windSpeed, windDirection),
    windSpeed,
    season: seasonOf(month),
    windows: windowsAt(light, progress, localHour(now)),
    holidayLights: month === 12,
    seed: Math.floor(now.getTime() / HOUR_MS),
    foreground,
    hasYard: foreground === home,
    smoke: temperature <= COLD,
    frostCovers: freezeAhead(weather) && condition !== 'snow',
    umbrella: precipitation !== null && !precipitation.now && precipitation.kind !== 'Snow',
  };
}

/**
 * The parts of the scene that change in steps. The home screen redraws when
 * this changes, so sunset, moonrise or the umbrella coming out are not missed.
 */
export function sceneStage(weather: WeatherResponse, now: Date): string {
  const { light, windows, moonUp, smoke, frostCovers, umbrella } = sceneOptions(weather, now);
  return JSON.stringify([light, windows, light === 'night' && moonUp, smoke, frostCovers, umbrella]);
}

/**
 * Draws the scene for this weather, ready to send to the display.
 *
 * The result is a 12-byte header and two ink planes. The header is "LDSC", a
 * version byte, a flags byte (bit 0: print text over the scene in white, not
 * black), width and height as big-endian 16-bit numbers, and two unused bytes.
 * The black plane follows, then the red one, each one bit per pixel with the
 * leftmost pixel in the highest bit.
 */
export function renderScene(weather: WeatherResponse, now: Date, foreground: Foreground = home): Buffer {
  const options = sceneOptions(weather, now, foreground);
  const canvas = drawScene(options);
  const whiteText = clearForText(canvas, options, {
    conditionsRight: conditionsRight(weather.current.condition),
    cornerLeft: CORNER_LEFT,
  });
  return encode(canvas, whiteText);
}

/**
 * Where the firmware's current conditions end: a large temperature, then lines
 * as long as the description. It is an estimate; the fade has a soft edge.
 */
function conditionsRight(description: string): number {
  return Math.min(Math.max(190 + description.length * 13, 340), 520);
}

function encode(canvas: Canvas, whiteText: boolean): Buffer {
  const { black, red } = toInkPlanes(canvas);
  const header = Buffer.alloc(SCENE_HEADER_BYTES);
  header.write('LDSC', 0, 'latin1');
  header.writeUInt8(SCENE_FORMAT_VERSION, 4);
  header.writeUInt8(whiteText ? FLAG_WHITE_TEXT : 0, 5);
  header.writeUInt16BE(SCENE_WIDTH, 6);
  header.writeUInt16BE(SCENE_HEIGHT, 8);
  return Buffer.concat([header, black, red]);
}
