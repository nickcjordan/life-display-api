/** Size of the scene: a band across the full width of the 800 x 480 panel. */
export const SCENE_WIDTH = 800;
export const SCENE_HEIGHT = 150;

/** The panel's three inks. */
export const WHITE = 0;
export const BLACK = 1;
export const RED = 2;
/** In Canvas.solid: no fixed ink here, use the black and red amounts. */
export const TONE = 255;

/**
 * The picture while it is being drawn. Each pixel is either a tone, made of an
 * amount of black and an amount of red ink from 0 to 1 with white as the rest,
 * or a fixed ink for crisp shapes. Halftoning turns tones into inks at the end.
 */
export class Canvas {
  readonly black = new Float32Array(SCENE_WIDTH * SCENE_HEIGHT);
  readonly red = new Float32Array(SCENE_WIDTH * SCENE_HEIGHT);
  readonly solid = new Uint8Array(SCENE_WIDTH * SCENE_HEIGHT).fill(TONE);

  setTone(i: number, black: number, red: number): void {
    this.black[i] = black;
    this.red[i] = red;
    this.solid[i] = TONE;
  }

  /** Puts a fixed ink at x, y, ignoring positions outside the picture. */
  dot(x: number, y: number, ink: number): void {
    if (x < 0 || x >= SCENE_WIDTH || y < 0 || y >= SCENE_HEIGHT) return;
    this.solid[y * SCENE_WIDTH + x] = ink;
  }

  /** How dark a pixel looks, from 0 (white) to 1 (black). Red counts as light. */
  darkness(i: number): number {
    if (this.solid[i] === TONE) return this.black[i];
    return this.solid[i] === BLACK ? 1 : 0;
  }
}

export function clamp(value: number, low = 0, high = 1): number {
  return value < low ? low : value > high ? high : value;
}

/** Eases from 0 at edge0 to 1 at edge1, flat beyond both. edge0 may be the larger. */
export function smooth(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
