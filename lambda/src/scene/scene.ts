import { BLACK, Canvas, RED, SCENE_HEIGHT, SCENE_WIDTH, TONE, WHITE, clamp, smooth } from './canvas';
import { Foreground, Label, LandTones, Season, Windows, drawForeground } from './foreground';
import { fractalNoise, seededRandom } from './noise';
import { drawChimneySmoke, drawFrostCovers, drawUmbrella } from './porch';
import { drawYard } from './yard';

export type Condition = 'clear' | 'partly' | 'overcast' | 'rain' | 'storm' | 'snow' | 'fog';
/** Sunrise and sunset each last from a little before to a little after the sun crosses the horizon. */
export type Light = 'sunrise' | 'day' | 'sunset' | 'night';

export interface SceneOptions {
  condition: Condition;
  light: Light;
  /** How far through that light it is, from 0 at its start to 1 at its end. At night, how far across the sky the moon is. */
  progress: number;
  /** Whether the moon is above the horizon. Matters only at night. */
  moonUp: boolean;
  /** 0 = new moon, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter. */
  moonPhase: number;
  /** How hard it rains or snows, 0 to 1. */
  intensity: number;
  /** Wind across the picture in mph: positive blows to the right. */
  wind: number;
  /** Wind speed in mph, whichever way it blows. */
  windSpeed: number;
  season: Season;
  windows: Windows;
  /** Coloured lights along the eaves after dark. */
  holidayLights: boolean;
  /** Chooses the shapes of the clouds and where rain, snow and stars fall. */
  seed: number;
  foreground: Foreground;
  /** Whether that foreground has the open lawn that drawYard furnishes. */
  hasYard: boolean;
  /** Smoke from the chimney: it is cold out. */
  smoke: boolean;
  /** Covers over the bushes: a freeze is coming. */
  frostCovers: boolean;
  /** An umbrella by the door: rain is coming. */
  umbrella: boolean;
}

interface Disc { x: number; y: number; radius: number }

/**
 * Where the sun or moon stands. The picture looks south, so it rises on the
 * left and sets on the right. In between it crosses the open sky over the
 * roof, clear of the trees, the chimney and the text the firmware prints.
 */
export function discFor({ light, progress }: Pick<SceneOptions, 'light' | 'progress'>): Disc {
  if (light === 'sunrise') return { x: 324, y: 128 - 28 * progress, radius: 25 };
  if (light === 'sunset') return { x: 769, y: 86 + 34 * progress, radius: 28 };
  if (light === 'night') return { x: 538 + 98 * progress, y: 53 - 3 * Math.sin(Math.PI * progress), radius: 22 };
  return { x: 484 + 158 * progress, y: 62 - 10 * Math.sin(Math.PI * progress), radius: 25 };
}

/** Shades of the Far, Mid and Near parts of the foreground. */
const TONES: Record<'night' | 'sunrise' | 'sunset' | 'wet' | 'day', LandTones> = {
  night: [[0.42, 0], [0.62, 0], [0.8, 0]],
  sunrise: [[0.08, 0.2], [0.2, 0.16], [0.42, 0.1]],
  sunset: [[0.24, 0.34], [0.4, 0.28], [0.58, 0.18]],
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
export function drawScene(options: SceneOptions): Canvas {
  const { condition, light, moonPhase, intensity, wind, season, windows, holidayLights, seed, foreground } = options;
  const canvas = new Canvas();
  const random = seededRandom(seed);
  const disc = discFor(options);
  const night = light === 'night';
  const wet = condition === 'rain' || condition === 'storm';
  const covered = isCovered(condition);

  if (night) {
    canvas.solid.fill(BLACK);
    if (!covered) {
      drawStars(canvas, random);
      if (options.moonUp) drawMoon(canvas, disc, moonPhase);
    }
  } else if (light === 'sunrise') {
    drawSunrise(canvas, disc);
  } else if (light === 'sunset') {
    drawSunset(canvas, disc, seed);
  } else {
    eachPixel((i, _x, y) => { canvas.red[i] = 0.1 * smooth(120, 10, y); });
    if (!covered) drawSun(canvas, disc, 0.5, 42);
  }

  if (condition === 'partly') drawPuffyClouds(canvas, random, light);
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

  const moonlight = covered || !options.moonUp ? 0.25 : 0.35 + 0.4 * ((1 - Math.cos(2 * Math.PI * moonPhase)) / 2);
  drawForeground(canvas, foreground, {
    tones: light === 'day' ? (wet ? TONES.wet : TONES.day) : TONES[light],
    snow: condition === 'snow',
    fade: condition === 'fog' ? 0.8 : undefined,
    edgeLight: night ? moonlight : condition === 'storm' ? 0.4 : undefined,
    season,
    windows,
    holidayLights: holidayLights && windows !== 'dark',
  });

  if (options.hasYard) {
    if (options.smoke) drawChimneySmoke(canvas, foreground, wind, night || condition === 'storm');
    drawYard(canvas, random, options);
    if (options.frostCovers) drawFrostCovers(canvas);
    if (options.umbrella) drawUmbrella(canvas);
  }

  if (condition === 'fog') drawFogBanks(canvas, seed, night);
  if (wet) drawRain(canvas, random, intensity, wind);
  else if (condition === 'snow') drawSnowfall(canvas, random, intensity, wind);
  else if (Math.abs(wind) >= WINDY_MPH) drawBlownLeaves(canvas, random, wind);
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
function drawMoon(canvas: Canvas, { x: centreX, y: centreY, radius }: Disc, phase: number): void {
  const angle = 2 * Math.PI * phase;
  const litShare = (1 - Math.cos(angle)) / 2;
  const seas = fractalNoise(31, 27, 27, 4);          // always the same seed: the moon's face does not change

  eachPixel((i, x, y) => {
    const dx = (x - centreX) / radius;
    const dy = (y - centreY) / radius;
    const d = Math.hypot(dx, dy);
    if (d < 1) {
      const nz = Math.sqrt(1 - d * d);
      const lit = smooth(0, 0.16, dx * Math.sin(angle) - nz * Math.cos(angle));
      const bright = lit * (0.8 + 0.2 * smooth(-0.15, 0.3, seas[i])) * (0.85 + 0.15 * nz);
      canvas.setTone(i, clamp(1 - bright, 0, 0.93), 0);
    } else {
      const halo = 0.42 * litShare * Math.exp((-(d - 1) * radius) / 46);
      if (halo > 0.003 && canvas.solid[i] !== WHITE) canvas.setTone(i, 1 - halo, 0);
    }
  });
}

/** A red disc in a glow that fades over `spread` pixels. */
function drawSun(canvas: Canvas, { x: centreX, y: centreY, radius }: Disc, glow: number, spread: number): void {
  eachPixel((i, x, y) => {
    const d = Math.hypot(x - centreX, y - centreY);
    canvas.red[i] = clamp(canvas.red[i] + glow * Math.exp(-Math.max(d - radius, 0) / spread), 0, 0.9);
    if (d < radius) canvas.solid[i] = RED;
  });
}

/** A clean pale sky with rays fanning out from a small sun. */
function drawSunrise(canvas: Canvas, disc: Disc): void {
  eachPixel((i, x, y) => {
    const dx = x - disc.x;
    const dy = y - disc.y;
    const d = Math.hypot(dx, dy);
    const ray = smooth(0.1, 0.7, Math.sin(Math.atan2(dy, dx) * 22));
    const horizon = 0.34 * Math.exp(-Math.max(118 - y, 0) / 16) * Math.exp(-Math.abs(dx) / 260);
    canvas.red[i] = horizon + 0.42 * ray * Math.exp(-d / 210) * smooth(20, 60, d);
  });
  drawSun(canvas, disc, 0.4, 26);
}

/** A big sun barred by cloud, in a sky that burns along the horizon under darkening streaks. */
function drawSunset(canvas: Canvas, disc: Disc, seed: number): void {
  eachPixel((i, x, y) => {
    const near = 0.4 + 0.6 * Math.exp(-Math.abs(x - disc.x) / 280);
    canvas.red[i] = 0.85 * near * Math.exp(-Math.max(116 - y, 0) / 54);
  });
  drawSun(canvas, disc, 0.35, 50);

  const wave = fractalNoise(seed + 11, 240, 160, 3);
  eachPixel((i, x, y) => {
    const streak = smooth(0.3, 0.85, Math.sin(y / 5.5 + wave[i] * 6)) * smooth(112, 60, y) * smooth(330, 520, x);
    if (canvas.solid[i] === RED) {
      for (const [barY, half] of [[-9, 1.5], [6, 2.5], [18, 3]]) {
        if (Math.abs(y - (disc.y + barY) - 3 * Math.sin(x / 30)) < half) canvas.setTone(i, 0.45, 0.4);
      }
    } else {
      canvas.black[i] = 0.42 * streak;
      canvas.red[i] *= 1 - 0.35 * streak;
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

/** Separate heaped clouds with flat bases, lit from above. One always sits partly over the sun or moon's path. */
function drawPuffyClouds(canvas: Canvas, random: () => number, light: Light): void {
  const night = light === 'night';
  const jitter = (spread: number) => (random() - 0.5) * spread;
  const clouds = [
    { x: 604 + jitter(50), base: 66 + jitter(8), width: 84 },
    { x: 752 + jitter(30), base: 58 + jitter(12), width: 66 },
    { x: 480 + jitter(20), base: 40 + jitter(8), width: 44 },
  ];
  for (const { x: centre, base, width } of clouds) {
    const puffs = [[0, 0.34], [-0.28, 0.24], [0.27, 0.26], [-0.47, 0.13], [0.46, 0.15], [0.1, 0.36]]
      .map(([dx, size]) => ({
        x: centre + dx * width + jitter(width * 0.08),
        y: base - size * width * 0.62,
        radius: size * width * (0.92 + random() * 0.16),
      }));
    const top = Math.min(...puffs.map((puff) => puff.y - puff.radius));
    // How far inside the cloud a point is, in pixels; negative is outside.
    const depth = (x: number, y: number) =>
      Math.min(base - y, Math.max(...puffs.map((puff) => puff.radius - Math.hypot(x - puff.x, y - puff.y))));
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(base, SCENE_HEIGHT); y++) {
      for (let x = Math.max(0, Math.floor(centre - width)); x < Math.min(centre + width, SCENE_WIDTH); x++) {
        const inside = depth(x, y);
        if (inside < 0) continue;
        const under = smooth(0.35, 1, (y - top) / (base - top));
        const i = y * SCENE_WIDTH + x;
        if (night) canvas.setTone(i, inside < 1.3 ? 0.2 : 0.42 + 0.34 * under, 0);
        else if (inside < 1.3) canvas.setTone(i, 0.75, 0);
        else canvas.setTone(i, 0.34 * under, light === 'day' ? 0 : 0.35 * under);
      }
    }
  }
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

/** From this wind speed leaves blow through the picture. */
const WINDY_MPH = 18;

/** How many pixels something falling is carried sideways for each pixel it drops. */
function slant(wind: number, weight: number): number {
  return clamp(wind / weight, -1.6, 1.6);
}

/** Streaks slanted by the wind, light on dark cloud and dark on light. Harder rain has more and longer ones. */
function drawRain(canvas: Canvas, random: () => number, intensity: number, wind: number): void {
  const drift = slant(wind, 22);
  const streaks = 230 + 800 * intensity * intensity;
  for (let n = 0; n < streaks; n++) {
    const startX = random() * (SCENE_WIDTH + 60) - 30;
    const startY = 30 + random() * (SCENE_HEIGHT - 44);
    const length = 8 + 6 * intensity + random() * 4;
    for (let t = 0; t < length; t++) {
      const x = Math.floor(startX + t * drift);
      const y = Math.floor(startY + t);
      if (x < 0 || x >= SCENE_WIDTH || y >= SCENE_HEIGHT) continue;
      const i = y * SCENE_WIDTH + x;
      if (canvas.solid[i] === TONE) canvas.solid[i] = canvas.black[i] > 0.38 ? WHITE : BLACK;
    }
  }
}

/** Flakes, more of them the harder it snows, trailing out sideways in a wind. */
function drawSnowfall(canvas: Canvas, random: () => number, intensity: number, wind: number): void {
  const flakes = 90 + 520 * intensity;
  const trail = Math.round(clamp(Math.abs(wind) / 7, 0, 4));
  for (let n = 0; n < flakes; n++) {
    const x = Math.floor(random() * (SCENE_WIDTH - 3));
    const y = Math.floor(random() * (SCENE_HEIGHT - 4));
    for (let t = 0; t <= 1 + trail; t++) {
      canvas.dot(x + t * (Math.sign(wind) || 1), y + (t >> 1), WHITE);
      canvas.dot(x + t * (Math.sign(wind) || 1), y + 1 + (t >> 1), WHITE);
    }
  }
}

/** Gust lines with a curl at the end, and leaves carried along under them. */
function drawBlownLeaves(canvas: Canvas, random: () => number, wind: number): void {
  const along = Math.sign(wind);
  const marked = new Set<number>();
  const mark = (x: number, y: number) => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || px >= SCENE_WIDTH || py < 0 || py >= SCENE_HEIGHT) return;
    const i = py * SCENE_WIDTH + px;
    if (marked.has(i)) return;                       // lines cross themselves; keep the first ink
    marked.add(i);
    canvas.solid[i] = canvas.darkness(i) > 0.5 ? WHITE : BLACK;
  };
  for (const [tail, y, length] of [[468, 96, 52], [560, 34, 60], [640, 88, 46], [745, 44, 34], [310, 92, 30]]) {
    const from = along > 0 ? tail : tail + length;
    for (let t = 0; t < length; t += 0.5) {
      mark(from + along * t, y + 2 * Math.sin(t / 11));
      if (t > length / 3) mark(from + along * t, y + 1 + 2 * Math.sin(t / 11));
    }
    const endY = y + 2 * Math.sin(length / 11);
    for (let a = 0; a < 4.4; a += 0.12) {
      const radius = 5 - a * 0.7;
      mark(from + along * (length + radius * Math.sin(a)), endY - 5 + radius * Math.cos(a));
    }
  }
  for (let n = 0; n < 10 + Math.abs(wind); n++) {
    const x = random() * SCENE_WIDTH;
    const y = 88 + random() * 56;
    for (const [dx, dy] of [[0, 0], [1, 0], [1, 1], [2, 1], [2, 0], [3, 1]]) mark(x + dx * along, y + dy);
  }
}

/** One bolt from cloud to rooftops, with the cloud around it lit up. */
function drawLightning(canvas: Canvas, random: () => number): void {
  const points: Array<[number, number]> = [[556, 30]];
  while (points[points.length - 1][1] < 92) {
    const [x, y] = points[points.length - 1];
    points.push([x - 15 + random() * 30, y + 9 + random() * 8]);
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

/** The current conditions end above this row. What stands in the yard starts below it. */
const TEXT_BOTTOM = 84;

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
  options: SceneOptions,
  { conditionsRight, cornerLeft }: TextAreas
): boolean {
  const { condition, light, foreground } = options;
  const whiteText = needsWhiteText(condition, light);
  const disc = discFor(options);
  const discInSky = !isCovered(condition) && (light !== 'night' || options.moonUp);
  quieten(canvas, foreground, whiteText, (x, y) => {
    const outX = Math.max(x - conditionsRight, 0) / 3.5;
    const outY = Math.max(y - TEXT_BOTTOM, 0);
    return smooth(30, 3, Math.hypot(outX, outY));
  });
  quieten(canvas, foreground, whiteText, (x, y) => {
    if (discInSky && Math.hypot(x - disc.x, y - disc.y) < disc.radius + 1) return 0;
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
    // Rain streaks, snowflakes and stars would get in the way of the letters.
    // The cut-off varies from place to place so that they do not stop at a line.
    const cutOff = 0.35 + 0.35 * Math.abs(Math.sin((x >> 2) * 12.9898));
    if (y < TEXT_BOTTOM && canvas.solid[i] !== TONE && canvas.solid[i] !== RED && fade > cutOff) {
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
