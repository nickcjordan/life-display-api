import { inflateSync } from 'zlib';
import { BLACK, Canvas, SCENE_HEIGHT, SCENE_WIDTH, WHITE } from './canvas';
import { NEIGHBORHOOD_LAYER } from './data/neighborhood';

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
  /** Solid shapes, and the lit windows in them. */
  Black: 4,
  White: 5,
} as const;

/** Decodes a layer written as deflated, base64 encoded labels. */
export function decodeForeground(packed: string): Foreground {
  const labels = new Uint8Array(inflateSync(Buffer.from(packed, 'base64')));
  if (labels.length !== SCENE_WIDTH * SCENE_HEIGHT) {
    throw new Error(`Foreground layer has ${labels.length} pixels, expected ${SCENE_WIDTH * SCENE_HEIGHT}`);
  }
  return labels;
}

/** Houses, live oaks, crepe myrtles and a water tower. */
export const neighborhood: Foreground = decodeForeground(NEIGHBORHOOD_LAYER);

/** The black and red amounts for the Far, Mid and Near labels. */
export type LandTones = readonly [far: readonly [number, number], mid: readonly [number, number], near: readonly [number, number]];

export interface LandOptions {
  tones: LandTones;
  /** Snow lies on roofs and trees and covers the ground. */
  snow?: boolean;
  /** Solid shapes fade to this shade of grey, as they do in fog. */
  fade?: number;
}

const SNOW_DEPTH = 3;

/** Draws the foreground over the sky. */
export function drawForeground(canvas: Canvas, layer: Foreground, { tones, snow, fade }: LandOptions): void {
  const groundY = snow ? groundLine(layer) : SCENE_HEIGHT;

  for (let y = 0; y < SCENE_HEIGHT; y++) {
    for (let x = 0; x < SCENE_WIDTH; x++) {
      const i = y * SCENE_WIDTH + x;
      const label = layer[i];
      if (label === Label.Sky) continue;

      if (label === Label.White) {
        canvas.solid[i] = WHITE;
      } else if (label === Label.Black) {
        if (y >= groundY || (snow && hasOpenAirAbove(layer, x, y))) canvas.solid[i] = WHITE;
        else if (fade !== undefined) canvas.setTone(i, fade, 0);
        else canvas.solid[i] = BLACK;
      } else {
        const [black, red] = tones[label - Label.Far];
        if (snow && label === Label.Near && hasOpenAirAbove(layer, x, y)) canvas.solid[i] = WHITE;
        else canvas.setTone(i, black, red);
      }
    }
  }
}

/** The first row that is solid from edge to edge, paths included: everything from there down is ground. */
function groundLine(layer: Foreground): number {
  for (let y = 0; y < SCENE_HEIGHT; y++) {
    const row = layer.subarray(y * SCENE_WIDTH, (y + 1) * SCENE_WIDTH);
    if (row.every((label) => label === Label.Black || label === Label.White)) return y;
  }
  return SCENE_HEIGHT;
}

/** Whether a pixel is close enough under the top of its shape for snow to lie on it. */
function hasOpenAirAbove(layer: Foreground, x: number, y: number): boolean {
  const own = layer[y * SCENE_WIDTH + x];
  for (let up = 1; up <= SNOW_DEPTH; up++) {
    if (y - up < 0) return true;
    // A paler label is something further away; a darker one shelters this pixel.
    const above = layer[(y - up) * SCENE_WIDTH + x];
    if (above !== own) return above < own;
  }
  return false;
}
