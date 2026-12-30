import { BLACK, Canvas, RED, SCENE_WIDTH, TONE, WHITE, clamp } from './canvas';
import { Foreground, Label } from './foreground';

/**
 * Things around the house that show the cold and what is on its way: smoke
 * from the chimney, covers over the bushes, an umbrella by the front door.
 */

const GROUND_Y = 138;
const CHIMNEY = { x: 502, top: 67 };
/** The bushes on the lawn: centre, half width and height. The front one last. */
const BUSHES = [[72, 17, 15], [42, 26, 24], [296, 15, 13]];
const UMBRELLA = { x: 639, top: 103, half: 20, depth: 13 };

/** Puffs of smoke rising from the chimney, fading as they go and leaning with the wind. */
export function drawChimneySmoke(canvas: Canvas, foreground: Foreground, wind: number, dark: boolean): void {
  const lean = clamp(wind / 18, -1.4, 1.4);
  const flat = 1 - 0.35 * Math.min(Math.abs(lean), 1);
  const puffs = Array.from({ length: 9 }, (_, n) => {
    const t = n / 8;
    return {
      x: CHIMNEY.x + lean * 80 * t ** 1.25 + (n % 2 ? 3.5 : -3.5) * (0.3 + t),
      y: CHIMNEY.top - 3 - 50 * t * flat,
      radius: 3.4 + 7 * t,
      left: 1 - 0.5 * t * t,
    };
  });
  for (let y = 0; y < CHIMNEY.top + 2; y++) {
    for (let x = 370; x < 640; x++) {
      const i = y * SCENE_WIDTH + x;
      if (foreground[i] !== Label.Sky) continue;
      let inside = -1;
      let left = 0;
      for (const puff of puffs) {
        const depth = puff.radius - Math.hypot(x - puff.x, y - puff.y);
        if (depth > inside) [inside, left] = [depth, puff.left];
      }
      if (inside < 0) continue;
      // A dark rim and a pale middle by day; by night the smoke itself is pale.
      const shade = dark ? (inside < 1.2 ? 0.5 : 0.22) : inside < 1.4 ? 0.9 : 0.08;
      const amount = (dark ? 0.9 : 1) * left;
      const behindBlack = canvas.darkness(i);
      const behindRed = canvas.solid[i] === RED ? 1 : canvas.solid[i] === TONE ? canvas.red[i] : 0;
      canvas.setTone(i, behindBlack + (shade - behindBlack) * amount, behindRed * (1 - amount));
    }
  }
}

/** Sheets thrown over the bushes, as people do before a freeze, held down with bricks. */
export function drawFrostCovers(canvas: Canvas): void {
  for (const [centre, bushHalf, bushHeight] of BUSHES) {
    const half = bushHalf + 5;
    const height = bushHeight + 5;
    const topAt = (dx: number) => {
      const across = Math.abs(dx) / half;
      const drape = across < 0.62 ? 1 - 0.3 * (across / 0.62) ** 2 : 0.7 - 0.62 * ((across - 0.62) / 0.38) ** 0.8;
      return Math.round(GROUND_Y - height * drape + 1.3 * Math.sin(dx * 0.42 + centre));
    };
    for (let dx = -half; dx <= half; dx++) {
      const top = topAt(dx);
      const hem = GROUND_Y + Math.round(1.4 * Math.sin(dx * 0.8));
      const nextTop = Math.max(topAt(dx - 1), topAt(dx + 1));
      for (let y = top; y <= hem; y++) {
        const edge = y <= Math.max(top, Math.min(nextTop - 1, hem)) || y === hem || Math.abs(dx) === half;
        // The side away from the light, and hollows between the folds.
        const shaded = (dx > half * 0.45 || y > GROUND_Y - height * 0.2) && (centre + dx + y) % 2 === 0;
        canvas.dot(centre + dx, y, edge || (shaded && y > top + 2) ? BLACK : WHITE);
      }
    }
    // Creases run from the shoulders of the bush out to the hem, no two alike.
    for (const [from, to, start] of [[-0.42, -0.66, 0.35], [-0.08, -0.16, 0.6], [0.3, 0.42, 0.45]]) {
      for (let t = start; t <= 1; t += 0.02) {
        const x = Math.round(centre + half * (from + (to - from) * t));
        canvas.dot(x, Math.round(GROUND_Y - height * 0.95 * (1 - t)), BLACK);
      }
    }
    for (const side of [-1, 1]) {
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 7; dx++) canvas.dot(centre + side * half - 3 + dx, GROUND_Y - 2 + dy, RED);
    }
  }
}

/** An open umbrella by the front door: rain is on its way. */
export function drawUmbrella(canvas: Canvas): void {
  const { x: centre, top, half, depth } = UMBRELLA;
  const box = (x: number, y: number, width: number, height: number, ink: number) => {
    for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) canvas.dot(x + dx, y + dy, ink);
  };
  // The stick and its hooked handle, dark with a pale rim so that it shows on the wall
  box(centre - 2, top - 4, 5, 34, WHITE);
  box(centre - 2, top + 26, 11, 7, WHITE);
  box(centre - 1, top - 3, 3, 33, BLACK);
  box(centre - 1, top + 29, 9, 3, BLACK);
  box(centre + 6, top + 26, 2, 4, BLACK);
  const panels = 5;
  for (let dx = -half - 1; dx <= half + 1; dx++) {
    const across = clamp(Math.abs(dx) / half);
    const dome = Math.round(top + depth * (1 - Math.sqrt(1 - across * across)));
    const along = clamp((dx + half) / (2 * half), 0, 0.999) * panels;
    const hem = Math.round(top + depth + 3 - 4 * Math.sin((along % 1) * Math.PI));
    for (let y = dome - 1; y <= Math.max(hem, dome) + 1; y++) {
      const rim = y === dome - 1 || y === Math.max(hem, dome) + 1 || Math.abs(dx) > half;
      const edge = y <= dome + 1 || y >= hem - 1;
      canvas.dot(centre + dx, y, rim ? WHITE : edge ? BLACK : Math.floor(along) % 2 ? WHITE : RED);
    }
  }
}
