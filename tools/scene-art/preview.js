// Draws the weather scene through a day, in every kind of weather and season,
// without calling the weather API, so a change to the drawing can be looked at.
//
//   cd lambda && npm run build && node ../tools/scene-art/preview.js <folder> [seed]
//
// Writes <name>.bin (what the device downloads) and .png for each.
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
  partly: ['partly-cloudy-day', 30, 'scattered clouds'],
  overcast: ['cloudy', 95, 'overcast clouds'],
  drizzle: ['rain', 95, 'drizzle'],
  rain: ['rain', 95, 'moderate rain'],
  downpour: ['rain', 95, 'heavy intensity rain'],
  storm: ['thunderstorm', 95, 'thunderstorm with heavy rain'],
  flurries: ['snow', 95, 'light snow'],
  snow: ['snow', 95, 'heavy snow'],
  fog: ['fog', 50, 'mist'],
};
// Hours are UTC on a day when the sun is up from 13:30 to 23:30: 7:30 AM to 5:30 PM in Dallas.
const times = { dawn: 13.1, sunrise: 13.8, morning: 15, noon: 18.5, afternoon: 21.5, sunset: 23.2, dusk: 23.9, evening: 26, late: 31 };
const cases = [
  ...Object.keys(times).map((time) => ['clear', time]),
  ...Object.keys(icons).flatMap((icon) => ['noon', 'sunset', 'evening'].map((time) => [icon, time])),
  ['clear', 'noon', { wind: 28, name: 'windy' }],
  ['partly', 'noon', { wind: 13, name: 'breezy' }],
  ['clear', 'noon', { wind: 0, name: 'calm' }],
  ['downpour', 'noon', { wind: 30, name: 'downpour-windy' }],
  ['clear', 'noon', { name: 'cue-umbrella', rainAhead: true }],
  ['overcast', 'afternoon', { name: 'cue-freeze', temperature: 41, overnightLow: 28, wind: 9 }],
  ['clear', 'evening', { name: 'cue-cold-night', temperature: 34, overnightLow: 26, wind: 3 }],
  ['clear', 'evening', { name: 'cue-no-moon', moonUp: false }],
  ['partly', 'noon', { name: 'cue-all', temperature: 40, overnightLow: 30, rainAhead: true, wind: 14 }],
  ...[['spring', 3], ['summer', 6], ['autumn', 10]].flatMap(([name, month]) =>
    ['noon', 'evening'].map((time) => ['clear', time, { month, name: `${name}-${time}` }])),
];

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

for (const [condition, time, { wind = 4, month = 11, name, temperature = 60, overnightLow = 50, rainAhead = false, moonUp = true } = {}] of cases) {
  const [icon, cloudCoverage, description] = icons[condition];
  const start = Date.UTC(2026, month, 12) + Number(process.argv[3] || 0) * 24 * HOUR;
  const began = process.hrtime.bigint();
  const scene = renderScene({
    current: {
      icon, cloudCoverage, temperature, condition: description, windSpeed: wind, windDirection: 290,
      sunrise: new Date(start + (times[time] >= 30 ? 37.5 : 13.5) * HOUR).toISOString(),
      sunset: new Date(start + (times[time] >= 30 ? 47.5 : 23.5) * HOUR).toISOString(),
    },
    overnightLow,
    hourly: [{ time: '4:00 PM', icon: 'cloudy', precipitationProbability: 0 }, { time: '5:00 PM', icon: rainAhead ? 'rain' : 'cloudy', precipitationProbability: 80 }],
    daily: [{
      moonPhase: 0.4,
      moonrise: new Date(start + (times[time] + (moonUp ? -5 : 3)) * HOUR).toISOString(),
      moonset: new Date(start + (times[time] + (moonUp ? 7 : 15)) * HOUR).toISOString(),
    }],
  }, new Date(start + times[time] * HOUR));
  const ms = Number(process.hrtime.bigint() - began) / 1e6;
  const file = path.join(folder, name || `${condition}-${time}`);
  fs.writeFileSync(file + '.bin', scene);
  fs.writeFileSync(file + '.png', png(scene.subarray(12), scene.readUInt16BE(6), scene.readUInt16BE(8)));
  console.log(`${path.basename(file)}: ${scene.length} bytes, flags ${scene[5]}, ${ms.toFixed(0)} ms`);
}
