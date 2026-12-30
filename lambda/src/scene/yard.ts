import { BLACK, Canvas, RED, SCENE_HEIGHT, SCENE_WIDTH, WHITE, clamp } from './canvas';
import type { SceneOptions } from './scene';

/**
 * The open yard beside the house. What is in it shows the weather: the flag
 * and the grass follow the wind, puddles come with rain, a snowman with snow.
 */

/** Where the lawn starts. */
const GROUND_Y = 138;
/** Open lawn, clear of the house, as [from, to] columns. */
const LAWNS = [[0, 388], [716, SCENE_WIDTH]];
const FLAG = { x: 232, top: 88, length: 38, height: 21 };
/** Wind speed at which the flag stands straight out. */
const FULL_FLAG_MPH = 20;
const CALM_MPH = 12;

type Yard = Pick<SceneOptions, 'condition' | 'light' | 'season' | 'intensity' | 'wind' | 'windSpeed'>;

export function drawYard(canvas: Canvas, random: () => number, yard: Yard): void {
  const { condition, light, season, intensity, windSpeed } = yard;
  const dark = light === 'night' || condition === 'storm';
  const wet = condition === 'rain' || condition === 'storm';
  const dry = condition === 'clear' || condition === 'partly';

  drawGrass(canvas, random, yard);
  if (condition === 'snow') drawSnowman(canvas, 118);
  if (wet) drawPuddles(canvas, intensity);
  if (season === 'autumn') drawFallenLeaves(canvas, random);
  if (dry && light !== 'night' && windSpeed < CALM_MPH) drawBirds(canvas, random);
  if (dry && light === 'night' && season === 'summer') drawFireflies(canvas, random);
  drawFlag(canvas, yard, dark);
}

/** Blades along the edge of the lawn, leaning with the wind. */
function drawGrass(canvas: Canvas, random: () => number, { wind, condition }: Yard): void {
  const lean = clamp(wind / 22, -1.3, 1.3);
  for (const [from, to] of LAWNS) {
    for (let x = from; x < to; x += 2) {
      const height = (condition === 'snow' ? 2 : 3) + random() * random() * 9;
      const own = lean + (random() - 0.5) * 0.5;
      for (let up = 0; up < height; up += 0.5) {
        const px = Math.round(x + own * up * (0.5 + up / height / 2));
        if (px >= from && px < to) canvas.dot(px, Math.round(GROUND_Y - up), BLACK);
      }
    }
  }
}

/** A Texas flag: hanging in a calm, straight out in a strong wind, on the side the wind blows to. */
function drawFlag(canvas: Canvas, { wind, windSpeed }: Yard, dark: boolean): void {
  const outline = dark ? WHITE : BLACK;
  for (let y = FLAG.top - 2; y <= GROUND_Y; y++) {
    canvas.dot(FLAG.x, y, outline);
    canvas.dot(FLAG.x + 1, y, outline);
  }
  canvas.dot(FLAG.x - 1, FLAG.top - 3, outline);
  for (let dx = 0; dx < 3; dx++) canvas.dot(FLAG.x + dx, FLAG.top - 3, outline);

  const side = wind < 0 ? -1 : 1;
  const strength = clamp(windSpeed / FULL_FLAG_MPH);
  const droop = (1 - strength) * 1.25;               // radians below level
  const start = side > 0 ? FLAG.x + 2 : FLAG.x - 1;
  for (let along = 0; along <= FLAG.length; along += 0.4) {
    const ripple = (0.8 + 1.2 * strength) * Math.sin(along / 3.6) * Math.min(along / 8, 1);
    for (let down = 0; down <= FLAG.height; down += 0.4) {
      const x = Math.round(start + side * along * Math.cos(droop));
      const y = Math.round(FLAG.top + down + along * Math.sin(droop) + ripple);
      if (y < GROUND_Y - 1) canvas.dot(x, y, flagInk(along, down, outline));
    }
  }
}

function flagInk(along: number, down: number, outline: number): number {
  const edge = down < 0.9 || down > FLAG.height - 0.9 || along > FLAG.length - 0.9;
  if (edge) return outline;
  if (along < 13) {
    const dx = Math.abs(along - 6.5);
    const dy = Math.abs(down - FLAG.height / 2);
    return dx * dy < 1 && dx + dy < 4.6 ? WHITE : BLACK;
  }
  return down < FLAG.height / 2 ? WHITE : RED;
}

/** Standing water on the lawn, more and wider the harder it rains, with rings where drops land. */
function drawPuddles(canvas: Canvas, intensity: number): void {
  const puddles = [[96, 144, 34], [286, 145, 26], [676, 144, 24], [188, 146, 22], [764, 145, 22], [34, 146, 18]];
  const count = Math.round(2 + 4 * intensity);
  for (const [centre, y, half] of puddles.slice(0, count)) {
    const width = half * (0.55 + 0.45 * intensity);
    for (let dy = -2; dy <= 2; dy++) {
      const reach = width * Math.sqrt(1 - (dy / 2.6) ** 2);
      for (let dx = -Math.floor(reach); dx <= reach; dx++) {
        const ring = Math.abs(Math.hypot(dx + width * 0.3, dy * 3) - 5) < 0.8 || Math.abs(Math.hypot(dx - width * 0.45, dy * 3) - 3.5) < 0.8;
        canvas.dot(centre + dx, y + dy, ring ? BLACK : WHITE);
      }
    }
  }
}

function drawSnowman(canvas: Canvas, x: number): void {
  const ball = (centreY: number, radius: number) => {
    for (let dy = -radius - 1; dy <= radius + 1; dy++) {
      for (let dx = -radius - 1; dx <= radius + 1; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= radius + 0.9) canvas.dot(x + dx, centreY + dy, d > radius - 0.3 ? BLACK : WHITE);
      }
    }
  };
  ball(132, 10);
  ball(117, 7);
  ball(106, 5);
  const box = (left: number, top: number, width: number, height: number, ink: number) => {
    for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) canvas.dot(x + left + dx, top + dy, ink);
  };
  box(-6, 101, 13, 2, BLACK);                         // hat
  box(-3, 94, 7, 7, BLACK);
  box(-3, 99, 7, 2, RED);
  box(-2, 105, 1, 2, BLACK);                          // eyes, nose, scarf, buttons
  box(2, 105, 1, 2, BLACK);
  box(0, 107, 5, 1, RED);
  box(-5, 111, 11, 2, RED);
  box(3, 113, 3, 5, RED);
  box(0, 116, 1, 2, BLACK);
  box(0, 120, 1, 2, BLACK);
  for (let t = 0; t < 12; t++) {                       // stick arms
    canvas.dot(x - 7 - t, 116 - (t >> 1), BLACK);
    canvas.dot(x + 7 + t, 116 - (t >> 1), BLACK);
  }
}

/** A few birds gliding low over the yard on a calm, dry day. */
function drawBirds(canvas: Canvas, random: () => number): void {
  const flockX = 40 + random() * 110;
  for (const [dx, dy] of [[0, 0], [17, -6], [31, 3]]) {
    const x = Math.round(flockX + dx);
    const y = Math.round(100 + dy + random() * 3);
    for (let t = 0; t <= 5; t++) {
      const lift = Math.round(2.4 * Math.sin((t / 5) * 2.2));
      for (const side of [-1, 1]) {
        canvas.dot(x + side * t, y - lift, BLACK);
        if (t < 4) canvas.dot(x + side * t, y - lift + 1, BLACK);
      }
    }
  }
}

/** Leaves on the lawn, thickest under the two big trees. */
function drawFallenLeaves(canvas: Canvas, random: () => number): void {
  for (const [centre, spread, count] of [[397, 90, 80], [702, 60, 45]]) {
    for (let n = 0; n < count; n++) {
      const x = Math.round(centre + (random() + random() - 1) * spread);
      const y = GROUND_Y + 1 + Math.floor(random() * (SCENE_HEIGHT - GROUND_Y - 2));
      if (x > 520 && x < 570) continue;                // the walk
      const ink = random() < 0.75 ? RED : WHITE;
      canvas.dot(x, y, ink);
      canvas.dot(x + 1, y, ink);
      if (random() < 0.5) canvas.dot(x + 1, y - 1, ink);
    }
  }
}

function drawFireflies(canvas: Canvas, random: () => number): void {
  for (let n = 0; n < 16; n++) {
    const x = Math.floor(random() * 330);
    const y = Math.floor(100 + random() * (SCENE_HEIGHT - 108));
    // A spark in a patch of dark, or it would be lost in the haze along the horizon.
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.hypot(dx, dy);
        if (d < 4.5) canvas.dot(x + dx, y + dy, d < 1.5 ? WHITE : BLACK);
      }
    }
  }
}
