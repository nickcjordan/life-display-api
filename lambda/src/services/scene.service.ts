import { WeatherResponse } from '../models/weather';
import { Canvas, SCENE_HEIGHT, SCENE_WIDTH } from '../scene/canvas';
import { Foreground, neighborhood } from '../scene/foreground';
import { toInkPlanes } from '../scene/halftone';
import { Condition, Light, SceneOptions, clearForText, drawScene } from '../scene/scene';

/** The sun counts as low from this long before to this long after it rises or sets. */
const LOW_SUN_MS = 35 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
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

export function sceneLight(now: Date, sunrise: string, sunset: string): Light {
  const time = now.getTime();
  const rise = Date.parse(sunrise);
  const set = Date.parse(sunset);
  if (Math.abs(time - rise) <= LOW_SUN_MS || Math.abs(time - set) <= LOW_SUN_MS) return 'low-sun';
  return time > rise && time < set ? 'day' : 'night';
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
export function renderScene(weather: WeatherResponse, now: Date, foreground: Foreground = neighborhood): Buffer {
  const { icon, cloudCoverage, sunrise, sunset } = weather.current;
  const options: SceneOptions = {
    condition: sceneCondition(icon, cloudCoverage),
    light: sceneLight(now, sunrise, sunset),
    moonPhase: weather.daily[0]?.moonPhase ?? 0.5,
    seed: Math.floor(now.getTime() / HOUR_MS),
    foreground,
  };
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
