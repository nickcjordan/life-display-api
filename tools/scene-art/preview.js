// Draws the weather scene for every condition and time of day, without calling
// the weather API, so a change to the drawing can be looked at.
//
//   cd lambda && npm run build && node ../tools/scene-art/preview.js <folder> [seed]
//
// Writes <condition>-<light>.bin (what the device downloads) and .png for each.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { renderScene } = require('../../lambda/dist/services/scene.service');

const folder = process.argv[2];
if (!folder) {
  console.error('usage: node preview.js <folder> [seed]');
  process.exit(2);
}
fs.mkdirSync(folder, { recursive: true });

const HOUR = 3600 * 1000;
const icons = {
  clear: ['clear-day', 0, 'clear sky'],
  partly: ['partly-cloudy-day', 20, 'few clouds'],
  overcast: ['cloudy', 95, 'overcast clouds'],
  rain: ['rain', 95, 'light rain'],
  storm: ['thunderstorm', 95, 'thunderstorm'],
  snow: ['snow', 95, 'light snow'],
  fog: ['fog', 50, 'mist'],
};
const start = Date.UTC(2026, 11, 29) + Number(process.argv[3] || 0) * 24 * HOUR;
const lights = { day: 19, 'low-sun': 23.4, night: 28 };

function png(planes, width, height) {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  const size = (width / 8) * height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * (width / 8) + (x >> 3);
      const bit = 0x80 >> (x & 7);
      const colour = planes[at] & bit ? [0, 0, 0] : planes[size + at] & bit ? [215, 25, 28] : [255, 255, 255];
      rows.set(colour, y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type, body) => {
    const data = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const out = Buffer.alloc(data.length + 8);
    out.writeUInt32BE(body.length, 0);
    data.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(data), data.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [condition, [icon, cloudCoverage, description]] of Object.entries(icons)) {
  for (const [light, hour] of Object.entries(lights)) {
    const began = process.hrtime.bigint();
    const scene = renderScene({
      current: {
        icon, cloudCoverage, condition: description,
        sunrise: new Date(start + 13.5 * HOUR).toISOString(),
        sunset: new Date(start + 23.5 * HOUR).toISOString(),
      },
      daily: [{ moonPhase: 0.7 }],
    }, new Date(start + hour * HOUR));
    const ms = Number(process.hrtime.bigint() - began) / 1e6;
    const name = path.join(folder, `${condition}-${light}`);
    fs.writeFileSync(name + '.bin', scene);
    fs.writeFileSync(name + '.png', png(scene.subarray(12), scene.readUInt16BE(6), scene.readUInt16BE(8)));
    console.log(`${path.basename(name)}: ${scene.length} bytes, flags ${scene[5]}, ${ms.toFixed(0)} ms`);
  }
}
