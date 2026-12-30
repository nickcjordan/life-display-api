import { Canvas, RED, SCENE_WIDTH, TONE, clamp } from './canvas';
import { Foreground, Label } from './foreground';

const CHIMNEY = { x: 502, top: 67 };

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
