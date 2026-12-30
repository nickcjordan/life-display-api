import { BLACK, Canvas, RED, SCENE_HEIGHT, SCENE_WIDTH, TONE } from './canvas';
import { BLUE_NOISE_TILE } from './data/blue-noise';

const TILE = 64;
const thresholds = Float32Array.from(Buffer.from(BLUE_NOISE_TILE, 'base64'), (v) => (v + 0.5) / 256);

/**
 * How light the panel measured, relative to white, when 0/16, 1/16 ... 16/16
 * of its pixels carried black or red ink. The firmware repo has the
 * measurements (docs/palette/ramps.json, blue-noise screen, after white).
 */
const MEASURED_BLACK = [1, 0.949, 0.893, 0.834, 0.758, 0.686, 0.62, 0.537, 0.451, 0.373, 0.293, 0.218, 0.151, 0.089, 0.043, 0.016, 0.001];
const MEASURED_RED = [1, 0.937, 0.872, 0.796, 0.715, 0.641, 0.578, 0.492, 0.416, 0.347, 0.272, 0.207, 0.152, 0.095, 0.048, 0.017, 0];

/** How far to correct for the panel, from 0 (not at all) to 1 (fully). Drawings look best half way. */
const CORRECTION = 0.5;

const STEPS = 256;
const blackCurve = inkCurve(MEASURED_BLACK);
const redCurve = inkCurve(MEASURED_RED);

/** A table from the tone that is wanted to the share of pixels that should carry ink. */
function inkCurve(measured: number[]): Float32Array {
  return Float32Array.from({ length: STEPS + 1 }, (_, step) => {
    const wanted = step / STEPS;
    if (wanted <= 0.004) return 0;
    if (wanted >= 0.995) return 1;

    // The light the wanted tone gives off, and the share of ink that measured the same.
    const tone = 1 - wanted;
    const light = tone <= 0.04045 ? tone / 12.92 : ((tone + 0.055) / 1.055) ** 2.4;
    let level = 0;
    while (level < measured.length - 1 && measured[level + 1] > light) level++;
    const next = Math.min(level + 1, measured.length - 1);
    const span = measured[level] - measured[next];
    const share = (level + (span > 0 ? (measured[level] - light) / span : 0)) / (measured.length - 1);
    return wanted + CORRECTION * (Math.min(share, 1) - wanted);
  });
}

export interface InkPlanes {
  /** One bit per pixel, 100 bytes per row, leftmost pixel in the highest bit; 1 means ink. */
  black: Buffer;
  red: Buffer;
}

/** Turns the drawing into black and red pixels. */
export function toInkPlanes(canvas: Canvas): InkPlanes {
  const rowBytes = SCENE_WIDTH / 8;
  const black = Buffer.alloc(rowBytes * SCENE_HEIGHT);
  const red = Buffer.alloc(rowBytes * SCENE_HEIGHT);

  for (let y = 0; y < SCENE_HEIGHT; y++) {
    for (let x = 0; x < SCENE_WIDTH; x++) {
      const i = y * SCENE_WIDTH + x;
      let ink = canvas.solid[i];
      if (ink === TONE) {
        const k = Math.min(Math.max(canvas.black[i], 0), 1);
        const r = Math.min(Math.max(canvas.red[i], 0), 1 - k);
        const blackShare = blackCurve[Math.round(k * STEPS)];
        const redShare = Math.min(redCurve[Math.round(r * STEPS)], 1 - blackShare);
        const threshold = thresholds[(y % TILE) * TILE + (x % TILE)];
        ink = threshold < blackShare ? BLACK : threshold < blackShare + redShare ? RED : 0;
      }
      const at = y * rowBytes + (x >> 3);
      const bit = 0x80 >> (x & 7);
      if (ink === BLACK) black[at] |= bit;
      if (ink === RED) red[at] |= bit;
    }
  }
  return { black, red };
}
