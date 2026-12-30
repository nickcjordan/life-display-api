import { inflateSync } from 'zlib';
import { BLACK, Canvas, RED, SCENE_HEIGHT, SCENE_WIDTH, WHITE } from './canvas';
import { HOME_BARE_LAYER, HOME_LAYER } from './data/home';

/**
 * What stands in front of the sky: one label per pixel, row by row. The sky is
 * drawn from the weather; the foreground is a fixed drawing in this format, so
 * one drawing can be swapped for another without touching the sky.
 */
export type Foreground = Uint8Array;

export const Label = {
  /** Nothing here; the sky shows. */
  Sky: 0,
  /** Shades that follow the light: distant things are paler than near ones. */
  Far: 1,
  Mid: 2,
  Near: 3,
  /** Solid shapes, and pale details such as a path. */
  Black: 4,
  White: 5,
  /** Windows lit in the evening, and the few still lit late at night. */
  Window: 6,
  LateWindow: 7,
  /** Leaves that change with the season, in front of something black or of a Near wall. */
  LeafOnBlack: 8,
  LeafOnWall: 9,
  /** The gutter line, which carries lights over the holidays. */
  Eaves: 10,
  /** The crown of a big tree: solid, with turning leaves in autumn. */
  Crown: 11,
} as const;

/** Decodes a layer written as deflated, base64 encoded labels. */
export function decodeForeground(packed: string): Foreground {
  const labels = new Uint8Array(inflateSync(Buffer.from(packed, 'base64')));
  if (labels.length !== SCENE_WIDTH * SCENE_HEIGHT) {
    throw new Error(`Foreground layer has ${labels.length} pixels, expected ${SCENE_WIDTH * SCENE_HEIGHT}`);
  }
  return labels;
}

/** A brick house with its trees, and open lawn on either side. */
export const home: Foreground = decodeForeground(HOME_LAYER);
/** The same with its trees bare, for winter. */
export const homeInWinter: Foreground = decodeForeground(HOME_BARE_LAYER);

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
/** Which windows are lit: none, all, or only the few left on late at night. */
export type Windows = 'dark' | 'lit' | 'late';

/** The black and red amounts for the Far, Mid and Near labels. */
export type LandTones = readonly [far: readonly [number, number], mid: readonly [number, number], near: readonly [number, number]];

export interface LandOptions {
  tones: LandTones;
  /** Snow lies on roofs and trees and covers the ground. */
  snow?: boolean;
  /** Solid shapes fade to this shade of grey, as they do in fog. */
  fade?: number;
  /** Light catching the tops of solid shapes in the dark, 0 to 1. */
  edgeLight?: number;
  season: Season;
  windows: Windows;
  holidayLights: boolean;
}

const SNOW_DEPTH = 3;
/** How far down from its top a shape catches light in the dark. */
const EDGE_DEPTH = 7;

/** Share of leaf pixels in leaf, and the inks a leaf is drawn in, one picked per pixel. */
const LEAVES: Record<Season, { cover: number; inks: readonly number[] }> = {
  winter: { cover: 0.14, inks: [WHITE] },
  spring: { cover: 0.85, inks: [RED, WHITE, WHITE, RED, WHITE] },
  summer: { cover: 0.62, inks: [WHITE] },
  autumn: { cover: 0.85, inks: [RED, RED, WHITE, RED] },
};

/** Share of a big tree's leaves that have turned in autumn. */
const TURNED = 0.4;

/** Draws the foreground over the sky. */
export function drawForeground(canvas: Canvas, layer: Foreground, options: LandOptions): void {
  const { tones, snow, fade, edgeLight } = options;
  const groundY = snow ? groundLine(layer) : SCENE_HEIGHT;

  for (let y = 0; y < SCENE_HEIGHT; y++) {
    for (let x = 0; x < SCENE_WIDTH; x++) {
      const i = y * SCENE_WIDTH + x;
      const label = plainLabel(canvas, layer[i], x, y, options);
      if (label === undefined) continue;

      if (label === Label.White) {
        canvas.solid[i] = WHITE;
      } else if (label === Label.Black) {
        if (y >= groundY || (snow && isMass(layer[i]) && holdsSnow(layer, x, y))) canvas.solid[i] = WHITE;
        else if (fade !== undefined) canvas.setTone(i, fade, 0);
        else {
          const depth = edgeLight && isMass(layer[i]) ? depthUnderOpenAir(layer, x, y, EDGE_DEPTH) : 0;
          if (depth > 0) canvas.setTone(i, 1 - edgeLight! * (1 - (depth - 1) / EDGE_DEPTH), 0);
          else canvas.solid[i] = BLACK;
        }
      } else {
        const [black, red] = tones[label - Label.Far];
        if (snow && label === Label.Near && depthUnderOpenAir(layer, x, y, SNOW_DEPTH) > 0) canvas.solid[i] = WHITE;
        else canvas.setTone(i, black, red);
      }
    }
  }
  if (options.holidayLights) drawHolidayLights(canvas, layer);
}

/** Solid shapes that snow settles on and moonlight catches. */
function isMass(label: number): boolean {
  return label === Label.Black || label === Label.Crown;
}

/** Snow lies a few pixels deep, but on a thin branch only along the top. */
function holdsSnow(layer: Foreground, x: number, y: number): boolean {
  const depth = depthUnderOpenAir(layer, x, y, SNOW_DEPTH);
  if (depth <= 1) return depth === 1;
  const own = layer[y * SCENE_WIDTH + x];
  for (let down = 1; down <= depth; down++) {
    if (layer[(y + down) * SCENE_WIDTH + x] !== own) return false;
  }
  return true;
}

/** Bulbs strung along the eaves, white and red in turn. */
function drawHolidayLights(canvas: Canvas, layer: Foreground): void {
  layer.forEach((label, i) => {
    const x = i % SCENE_WIDTH;
    if (label !== Label.Eaves || x % 9 !== 0) return;
    const ink = (x / 9) % 2 ? RED : WHITE;
    const y = Math.floor(i / SCENE_WIDTH);
    for (let dy = 0; dy < 5; dy++) {
      for (let dx = 0; dx < 4; dx++) {
        const corner = (dx === 0 || dx === 3) && (dy === 0 || dy === 4);
        if (!corner) canvas.dot(x + dx, y + dy, ink);
      }
    }
  });
}

/**
 * Settles the labels that depend on the season or the hour. Returns the plain
 * label to draw, or undefined when there is nothing more to do for this pixel.
 */
function plainLabel(canvas: Canvas, label: number, x: number, y: number, options: LandOptions): number | undefined {
  const { season, windows, holidayLights } = options;
  switch (label) {
    case Label.Sky:
      return undefined;
    case Label.Window:
      return windows === 'lit' ? Label.White : Label.Black;
    case Label.LateWindow:
      return windows === 'dark' ? Label.Black : Label.White;
    case Label.Eaves:
      return holidayLights ? Label.Black : Label.White;
    case Label.Crown: {
      const turned = season === 'autumn' ? scatter(x >> 1, (y >> 1) + 500) : 1;
      if (turned >= TURNED) return Label.Black;
      canvas.solid[y * SCENE_WIDTH + x] = turned < TURNED * 0.85 ? RED : WHITE;
      return undefined;
    }
    case Label.LeafOnBlack:
    case Label.LeafOnWall: {
      const { cover, inks } = LEAVES[season];
      const pick = scatter(x >> 1, y >> 1);
      if (pick >= cover) return label === Label.LeafOnBlack ? Label.Black : Label.Near;
      canvas.solid[y * SCENE_WIDTH + x] = inks[Math.floor((pick / cover) * 997) % inks.length];
      return undefined;
    }
    default:
      return label;
  }
}

/** A fixed random number from 0 to 1 for a place, so leaves do not move between pictures. */
function scatter(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** The first row that is solid from edge to edge, paths included: everything from there down is ground. */
function groundLine(layer: Foreground): number {
  for (let y = 0; y < SCENE_HEIGHT; y++) {
    const row = layer.subarray(y * SCENE_WIDTH, (y + 1) * SCENE_WIDTH);
    if (row.every((label) => label >= Label.Black)) return y;
  }
  return SCENE_HEIGHT;
}

/**
 * How many pixels down from the top of its shape a pixel is, counting from 1,
 * or 0 if that is more than `limit` or something nearer hangs over it.
 */
function depthUnderOpenAir(layer: Foreground, x: number, y: number, limit: number): number {
  const own = layer[y * SCENE_WIDTH + x];
  for (let up = 1; up <= limit; up++) {
    if (y - up < 0) return up;
    // A paler label is something further away; a darker one shelters this pixel.
    const above = layer[(y - up) * SCENE_WIDTH + x];
    if (above !== own) return above < own ? up : 0;
  }
  return 0;
}
