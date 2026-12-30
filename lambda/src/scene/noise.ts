import { SCENE_HEIGHT, SCENE_WIDTH } from './canvas';

/** A repeatable stream of random numbers in [0, 1) (mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Weights of the four nearest grid points for cubic interpolation. */
function cubicWeights(t: number): [number, number, number, number] {
  const a = -0.75;
  const near = (d: number) => ((a + 2) * d - (a + 3)) * d * d + 1;
  const far = (d: number) => ((a * d - 5 * a) * d + 8 * a) * d - 4 * a;
  return [far(1 + t), near(t), near(1 - t), far(2 - t)];
}

/**
 * Smooth fractal noise over the whole scene, roughly in [-1, 1]. scaleX and
 * scaleY are the size in pixels of its largest features; each further octave
 * adds detail at half the size and half the strength.
 */
export function fractalNoise(seed: number, scaleX: number, scaleY: number, octaves: number): Float32Array {
  const random = seededRandom(seed);
  const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const out = new Float32Array(SCENE_WIDTH * SCENE_HEIGHT);
  let strength = 1;
  let total = 0;

  for (let octave = 0; octave < octaves; octave++) {
    const stepX = scaleX / 2 ** octave;
    const stepY = scaleY / 2 ** octave;
    const cols = Math.ceil(SCENE_WIDTH / stepX) + 4;
    const rows = Math.ceil(SCENE_HEIGHT / stepY) + 4;
    const grid = Float32Array.from({ length: cols * rows }, gaussian);

    // Between grid rows first, then along the row that gives.
    const line = new Float32Array(cols);
    for (let y = 0; y < SCENE_HEIGHT; y++) {
      const gy = Math.floor(y / stepY);
      const wy = cubicWeights(y / stepY - gy);
      for (let c = 0; c < cols; c++) {
        line[c] = wy[0] * grid[gy * cols + c] + wy[1] * grid[(gy + 1) * cols + c]
          + wy[2] * grid[(gy + 2) * cols + c] + wy[3] * grid[(gy + 3) * cols + c];
      }
      for (let x = 0; x < SCENE_WIDTH; x++) {
        const gx = Math.floor(x / stepX);
        const wx = cubicWeights(x / stepX - gx);
        out[y * SCENE_WIDTH + x] += strength
          * (wx[0] * line[gx] + wx[1] * line[gx + 1] + wx[2] * line[gx + 2] + wx[3] * line[gx + 3]);
      }
    }
    total += strength;
    strength /= 2;
  }

  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
