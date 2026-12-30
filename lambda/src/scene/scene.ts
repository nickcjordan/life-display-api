import { BLACK, Canvas, RED, SCENE_HEIGHT, SCENE_WIDTH, TONE, WHITE, clamp, smooth } from './canvas';
import { Foreground, Label, LandTones, drawForeground } from './foreground';
import { fractalNoise, seededRandom } from './noise';

export type Condition = 'clear' | 'partly' | 'overcast' | 'rain' | 'storm' | 'snow' | 'fog';
/** Low sun covers both the hour around sunrise and the one around sunset. */
export type Light = 'day' | 'low-sun' | 'night';

export interface SceneOptions {
  condition: Condition;
  light: Light;
  /** 0 = new moon, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter. */
  moonPhase: number;
  /** Chooses the shapes of the clouds and where rain, snow and stars fall. */
  seed: number;
  foreground: Foreground;
}

const DISC_X = 560;
const DISC_Y = 50;
const DISC_RADIUS = 30;
const LOW_SUN_Y = 74;
const LOW_SUN_RADIUS = 44;

/** Shades of the Far, Mid and Near parts of the foreground. */
const TONES: Record<'night' | 'lowSun' | 'wet' | 'day', LandTones> = {
  night: [[0.42, 0], [0.62, 0], [0.8, 0]],
  lowSun: [[0.2, 0.3], [0.34, 0.24], [0.52, 0.16]],
  wet: [[0.4, 0], [0.52, 0], [0.66, 0]],
  day: [[0.22, 0.04], [0.36, 0.03], [0.54, 0.02]],
};

/** How dark a full cover of cloud is where it is lit, and how much darker underneath. */
const CLOUD_SHADE: Partial<Record<Condition, readonly [base: number, under: number]>> = {
  overcast: [0.16, 0.3],
  snow: [0.22, 0.2],
  rain: [0.3, 0.34],
  storm: [0.56, 0.36],
};

/** Whether cloud hides the whole sky, sun and moon included. */
function isCovered(condition: Condition): boolean {
  return condition in CLOUD_SHADE;
}

function eachPixel(visit: (i: number, x: number, y: number) => void): void {
  for (let y = 0, i = 0; y < SCENE_HEIGHT; y++) {
    for (let x = 0; x < SCENE_WIDTH; x++, i++) visit(i, x, y);
  }
}

/** Draws the sky for this weather and time of day, with the foreground in front of it. */
export function drawScene({ condition, light, moonPhase, seed, foreground }: SceneOptions): Canvas {
  const canvas = new Canvas();
  const random = seededRandom(seed);
  const night = light === 'night';
  const wet = condition === 'rain' || condition === 'storm';
  const covered = isCovered(condition);

  if (night) {
    canvas.solid.fill(BLACK);
    if (!covered) {
      drawStars(canvas, random);
      drawMoon(canvas, moonPhase);
    }
  } else if (light === 'low-sun') {
    drawLowSun(canvas, seed);
  } else {
    eachPixel((i, _x, y) => { canvas.red[i] = 0.1 * smooth(120, 10, y); });
    if (!covered) drawSun(canvas, DISC_Y, DISC_RADIUS);
  }

  if (condition === 'partly') drawBrokenCloud(canvas, seed, night);
  if (covered) drawCloudCover(canvas, seed, CLOUD_SHADE[condition]!, night);
  if (condition === 'fog' && !night) {
    const haze = fractalNoise(seed + 3, 200, 200, 3);
    eachPixel((i) => {
      canvas.black[i] = Math.max(canvas.black[i], 0.1 + 0.06 * haze[i]);
      canvas.red[i] *= 0.6;
    });
  }
  if (condition === 'storm') drawLightning(canvas, random);
  if (night) drawHorizonGlow(canvas);

  const tones = night ? TONES.night : light === 'low-sun' ? TONES.lowSun : wet ? TONES.wet : TONES.day;
  drawForeground(canvas, foreground, {
    tones,
    snow: condition === 'snow',
    fade: condition === 'fog' ? 0.8 : undefined,
  });

  if (condition === 'fog') drawFogBanks(canvas, seed, night);
  if (wet) drawRain(canvas, random, condition === 'storm' ? 700 : 480);
  if (condition === 'snow') drawSnowfall(canvas, random);
  return canvas;
}

function drawStars(canvas: Canvas, random: () => number): void {
  for (let n = 0; n < 110; n++) {
    const x = Math.floor(random() * SCENE_WIDTH);
    const y = Math.floor(random() * 118);
    const size = random() < 0.22 ? 2 : 1;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) canvas.dot(x + dx, y + dy, WHITE);
    }
  }
}

/** The moon as it looks tonight, with a halo that grows with how much of it is lit. */
function drawMoon(canvas: Canvas, phase: number): void {
  const angle = 2 * Math.PI * phase;
  const litShare = (1 - Math.cos(angle)) / 2;
  const seas = fractalNoise(31, 27, 27, 4);          // always the same seed: the moon's face does not change

  eachPixel((i, x, y) => {
    const dx = (x - DISC_X) / DISC_RADIUS;
    const dy = (y - DISC_Y) / DISC_RADIUS;
    const d = Math.hypot(dx, dy);
    if (d < 1) {
      const nz = Math.sqrt(1 - d * d);
      const lit = smooth(0, 0.16, dx * Math.sin(angle) - nz * Math.cos(angle));
      const bright = lit * (0.8 + 0.2 * smooth(-0.15, 0.3, seas[i])) * (0.85 + 0.15 * nz);
      canvas.setTone(i, clamp(1 - bright, 0, 0.93), 0);
    } else {
      const halo = 0.42 * litShare * Math.exp((-(d - 1) * DISC_RADIUS) / 46);
      if (halo > 0.003 && canvas.solid[i] !== WHITE) canvas.setTone(i, 1 - halo, 0);
    }
  });
}

function drawSun(canvas: Canvas, centreY: number, radius: number): void {
  eachPixel((i, x, y) => {
    const d = Math.hypot(x - DISC_X, y - centreY);
    canvas.red[i] = clamp(canvas.red[i] + 0.5 * Math.exp(-Math.max(d - radius, 0) / 42), 0, 0.9);
    if (d < radius) canvas.solid[i] = RED;
  });
}

/** A big sun low over the horizon, barred by thin cloud, in a sky that reddens towards the ground. */
function drawLowSun(canvas: Canvas, seed: number): void {
  eachPixel((i, _x, y) => { canvas.red[i] = 0.62 * Math.exp(-Math.max(112 - y, 0) / 52); });
  drawSun(canvas, LOW_SUN_Y, LOW_SUN_RADIUS);

  const wave = fractalNoise(seed + 11, 160, 160, 3);
  const drift = fractalNoise(seed + 5, 220, 220, 2);
  eachPixel((i, x, y) => {
    if (y < 112) canvas.red[i] *= 1 - 0.45 * smooth(0.25, 0.6, 0.5 * Math.sin(y / 5 + wave[i] * 5) + 0.5 + 0.5 * drift[i]);
    if (canvas.solid[i] !== RED) return;
    for (const [barY, half] of [[-10, 2], [8, 3], [24, 3]]) {
      if (Math.abs(y - (LOW_SUN_Y + barY) - 4 * Math.sin(x / 45)) < half) canvas.setTone(i, 0, 0.35);
    }
  });
}

interface Clouds {
  /** How much cloud covers each pixel, 0 to 1. */
  density: Float32Array;
  /** How brightly each pixel of cloud is lit from above, 0 to 1. */
  lit: Float32Array;
}

/** Cloud shapes, thinning out towards the row `low`. */
function makeClouds(seed: number, cover: number, low: number): Clouds {
  const shape = fractalNoise(seed, 176, 80, 5);
  const density = new Float32Array(shape.length);
  eachPixel((i, _x, y) => {
    const height = smooth(low, low - 85, y);
    density[i] = smooth(0, 0.32, shape[i] + (cover - 0.5) * 1.3 + 0.35 * (height - 0.6))
      * smooth(0, 0.25, height + cover - 0.45);
  });

  const soft = blur(density);
  const lit = new Float32Array(shape.length);
  eachPixel((i, _x, y) => {
    const above = y > 0 ? soft[i - SCENE_WIDTH] : soft[i];
    const below = y < SCENE_HEIGHT - 1 ? soft[i + SCENE_WIDTH] : soft[i];
    lit[i] = clamp(0.5 + ((below - above) / 2) * 18);
  });
  return { density, lit };
}

/** A small Gaussian blur, rows then columns. */
function blur(values: Float32Array): Float32Array {
  const radius = 5;
  const weights = Array.from({ length: 2 * radius + 1 }, (_, n) => Math.exp(-((n - radius) ** 2) / 8));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const pass = (from: Float32Array, stride: number, position: (x: number, y: number) => number, length: number) => {
    const to = new Float32Array(from.length);
    eachPixel((i, x, y) => {
      const at = position(x, y);
      let sum = 0;
      for (let n = -radius; n <= radius; n++) {
        sum += weights[n + radius] * from[i + (clamp(at + n, 0, length - 1) - at) * stride];
      }
      to[i] = sum / total;
    });
    return to;
  };
  return pass(pass(values, 1, (x) => x, SCENE_WIDTH), SCENE_WIDTH, (_x, y) => y, SCENE_HEIGHT);
}

/** Lays cloud over the sky, hiding whatever of it the cloud covers. */
function layCloud(canvas: Canvas, { density, lit }: Clouds, base: number, under: number): void {
  eachPixel((i) => {
    const d = density[i];
    if (d <= 0.02) return;
    const shade = clamp(base + under * (1 - lit[i]), 0, 0.97);
    if (canvas.solid[i] === TONE) {
      canvas.black[i] = canvas.black[i] * (1 - d) + shade * d;
      canvas.red[i] *= 1 - d;
    } else if (canvas.solid[i] === BLACK) {
      canvas.setTone(i, 1 - d + shade * d, 0);
    } else if (d > 0.35) {
      canvas.setTone(i, shade, 0);                   // in front of the sun or a star
    }
  });
}

function drawBrokenCloud(canvas: Canvas, seed: number, night: boolean): void {
  layCloud(canvas, makeClouds(seed + 7, 0.5, 96), night ? 0.62 : 0.02, night ? 0.3 : 0.34);
}

function drawCloudCover(canvas: Canvas, seed: number, [base, under]: readonly [number, number], night: boolean): void {
  const clouds = makeClouds(seed + 9, 0.95, 125);
  eachPixel((i, _x, y) => { clouds.density[i] = Math.max(clouds.density[i], 0.82 * smooth(132, 60, y)); });
  layCloud(canvas, clouds, night ? base * 0.4 + 0.58 : base, night ? under * 0.7 : under);
}

/** Light along the horizon at night, so the black houses and trees stand out against the sky. */
function drawHorizonGlow(canvas: Canvas): void {
  eachPixel((i, _x, y) => {
    const glow = 0.55 * smooth(58, 132, y);
    if (glow <= 0.03 || canvas.solid[i] === WHITE) return;
    canvas.setTone(i, Math.min(canvas.darkness(i), 1 - glow), 0);
  });
}

function drawFogBanks(canvas: Canvas, seed: number, night: boolean): void {
  const shade = night ? 0.55 : 0.04;
  for (const [centre, thickness] of [[102, 7], [120, 8], [136, 6]]) {
    const wander = fractalNoise(seed + centre, 260, 260, 2);
    eachPixel((i, _x, y) => {
      if (canvas.solid[i] !== TONE) return;
      const lift = 0.85 * Math.exp(-(((y - centre - 5 * wander[i]) / thickness) ** 2));
      canvas.black[i] = canvas.black[i] * (1 - lift) + shade * lift;
    });
  }
}

/** Slanting streaks, light on dark cloud and dark on light. */
function drawRain(canvas: Canvas, random: () => number, streaks: number): void {
  for (let n = 0; n < streaks; n++) {
    const startX = random() * (SCENE_WIDTH + 30) - 10;
    const startY = 34 + random() * (SCENE_HEIGHT - 48);
    const length = 8 + random() * 6;
    for (let t = 0; t < length; t++) {
      const x = Math.floor(startX - t * 0.28);
      const y = Math.floor(startY + t);
      if (x < 0 || x >= SCENE_WIDTH || y >= SCENE_HEIGHT) continue;
      const i = y * SCENE_WIDTH + x;
      if (canvas.solid[i] === TONE) canvas.solid[i] = canvas.black[i] > 0.5 ? WHITE : BLACK;
    }
  }
}

function drawSnowfall(canvas: Canvas, random: () => number): void {
  for (let n = 0; n < 240; n++) {
    const x = Math.floor(random() * (SCENE_WIDTH - 3));
    const y = Math.floor(random() * (SCENE_HEIGHT - 4));
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) canvas.dot(x + dx, y + dy, WHITE);
  }
}

/** One bolt from cloud to rooftops, with the cloud around it lit up. */
function drawLightning(canvas: Canvas, random: () => number): void {
  const points: Array<[number, number]> = [[640, 30]];
  while (points[points.length - 1][1] < 118) {
    const [x, y] = points[points.length - 1];
    points.push([x - 16 + random() * 28, y + 9 + random() * 8]);
  }
  eachPixel((i, x, y) => {
    let nearest = Infinity;
    for (let n = 1; n < points.length; n++) {
      const [ax, ay] = points[n - 1];
      const [bx, by] = points[n];
      const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2));
      nearest = Math.min(nearest, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
    }
    canvas.black[i] *= 1 - 0.4 * Math.exp(-(nearest ** 2) / 162);
    if (nearest < 1.7) canvas.solid[i] = WHITE;
  });
}

export interface TextAreas {
  /** Right-hand edge of the current conditions, which start at the left of the band. */
  conditionsRight: number;
  /** Left-hand edge of the small line at the top right. */
  cornerLeft: number;
}

/** Whether text on this sky is printed in white. Otherwise it is printed in black. */
function needsWhiteText(condition: Condition, light: Light): boolean {
  return light === 'night' || condition === 'storm';
}

/**
 * Quietens the sky where the firmware prints over it: dark behind white text,
 * light behind black. The foreground, and the sun or moon, stay as they are.
 * Returns whether to print in white.
 */
export function clearForText(
  canvas: Canvas,
  { condition, light, foreground }: SceneOptions,
  { conditionsRight, cornerLeft }: TextAreas
): boolean {
  const whiteText = needsWhiteText(condition, light);
  const discInSky = !isCovered(condition) && light !== 'low-sun';
  quieten(canvas, foreground, whiteText, (x, y) => {
    const outX = Math.max(x - conditionsRight, 0) / 3.5;
    const outY = Math.max(y - 84, 0);
    return smooth(30, 3, Math.hypot(outX, outY));
  });
  quieten(canvas, foreground, whiteText, (x, y) => {
    if (discInSky && Math.hypot(x - DISC_X, y - DISC_Y) < DISC_RADIUS + 1) return 0;
    const outX = Math.max(cornerLeft - x, 0) / 3.5;
    const outY = Math.max(y - 24, 0);
    return smooth(40, 1, Math.hypot(outX, outY));
  });
  return whiteText;
}

/** Fades the sky towards one shade; `amount` says how strongly at each pixel, 0 to 1. */
function quieten(canvas: Canvas, foreground: Foreground, toDark: boolean, amount: (x: number, y: number) => number): void {
  eachPixel((i, x, y) => {
    if (foreground[i] !== Label.Sky) return;
    const fade = amount(x, y);
    if (fade <= 0) return;
    if (canvas.solid[i] !== TONE && canvas.solid[i] !== RED && fade > 0.15) {
      // Rain streaks, snowflakes and stars would get in the way of the letters.
      canvas.setTone(i, toDark ? 1 : canvas.black[i], canvas.red[i]);
    }
    if (toDark) {
      canvas.black[i] += (1 - canvas.black[i]) * 0.94 * fade;
    } else {
      canvas.black[i] *= 1 - 0.94 * fade;
    }
    canvas.red[i] *= 1 - 0.9 * fade;
  });
}
