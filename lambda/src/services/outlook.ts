import { HourlyForecast, WeatherResponse } from '../models/weather';

/**
 * What is worth knowing about the hours ahead: short phrases for the home
 * screen, and where the moon is.
 */

const TIMEZONE = process.env.TIMEZONE || 'America/Chicago';
const HOUR_MS = 60 * 60 * 1000;

/** How far ahead the phrases look, so that "5 PM" can only mean the next one. */
const HOURS_AHEAD = 12;
/** An hour counts as wet from this chance of rain or snow, in percent. */
const LIKELY = 40;
const FREEZING = 32;
const STRONG_GUST_MPH = 30;
const HEAVY_RAIN_MM = 25;
const HOT_FEELS_LIKE = 103;
const HIGH_UV = 8;
const EXTREME_UV = 11;
/** The sun stops being strong about this long before it sets. */
const LOW_UV_MS = 3 * HOUR_MS;
const BIG_CHANGE = 12;
/** Roughly how long the moon stays up. */
const MOON_UP_MS = 12.4 * HOUR_MS;

const WET: Record<string, string> = { rain: 'Rain', thunderstorm: 'Storms', snow: 'Snow' };

export interface Precipitation {
  kind: string; // "Rain", "Storms" or "Snow"
  /** Falling now, rather than on its way. */
  now: boolean;
  /** When it starts or, if it is falling now, when it stops: "4 PM". Null if it goes on past the forecast. */
  at: string | null;
}

/** The rain or snow falling now, or else the next in the coming twelve hours. */
export function nextPrecipitation({ current, hourly }: WeatherResponse): Precipitation | null {
  // hourly[0] is the hour already under way; `current` is the better source for it.
  const ahead = hourly.slice(1, HOURS_AHEAD);
  const wet = (hour: HourlyForecast) => hour.icon in WET && hour.precipitationProbability >= LIKELY;
  if (current.icon in WET) {
    const dry = ahead.find((hour) => !wet(hour));
    return { kind: WET[current.icon], now: true, at: dry ? onTheHour(dry.time) : null };
  }
  const start = ahead.find(wet);
  return start ? { kind: WET[start.icon], now: false, at: onTheHour(start.time) } : null;
}

/** Whether the moon is up and how far across the sky it is, 0 to 1. Null when it is down. */
export function moonProgress({ daily }: WeatherResponse, now: Date): number | null {
  const time = now.getTime();
  // The weather service gives 0 for a day on which the moon does not rise or set.
  const times = (key: 'moonrise' | 'moonset') =>
    daily.slice(0, 3).map((day) => Date.parse(day[key])).filter((at) => at > 0).sort((a, b) => a - b);
  const nextRise = times('moonrise').find((at) => at > time) ?? Infinity;
  const nextSet = times('moonset').find((at) => at > time) ?? Infinity;
  if (nextSet >= nextRise || nextSet === Infinity) return null;
  const rise = times('moonrise').filter((at) => at <= time).pop() ?? nextSet - MOON_UP_MS;
  return Math.min(Math.max((time - rise) / (nextSet - rise), 0), 1);
}

/**
 * One or two phrases for the home screen, most useful first. On a day with
 * little to say, the next sunset or sunrise fills in.
 */
export function highlightsFor(weather: WeatherResponse, now: Date): string[] {
  const { current, daily, overnightLow } = weather;
  const hourly = weather.hourly.slice(0, HOURS_AHEAD);
  const [today, tomorrow] = daily;
  const time = now.getTime();
  const phrases: string[] = [];

  const falling = nextPrecipitation(weather);
  if (falling) {
    if (!falling.now) phrases.push(`${falling.kind} from ${falling.at}`);
    else if (falling.at) phrases.push(`${falling.kind} until ${falling.at}`);
    else phrases.push(`${falling.kind} past ${onTheHour(hourly[hourly.length - 1]?.time ?? 'midnight')}`);
  }

  if (overnightLow !== null && overnightLow <= FREEZING) {
    phrases.push(`Freeze ${localHour(now) < 9 ? 'this morning' : 'tonight'}, ${overnightLow}`);
  }

  const gust = Math.max(current.windGust || 0, ...hourly.map((hour) => hour.windGust || 0));
  if (gust >= STRONG_GUST_MPH) phrases.push(`Gusts to ${gust} mph`);

  const rain = hourly.reduce((sum, hour) => sum + (hour.rainVolume ?? 0), 0);
  if (rain >= HEAVY_RAIN_MM) phrases.push(`${(rain / 25.4).toFixed(1)} in of rain`);

  const hottest = hourly.reduce<HourlyForecast | null>((top, hour) => (!top || hour.feelsLike > top.feelsLike ? hour : top), null);
  if (hottest && hottest.feelsLike >= HOT_FEELS_LIKE) {
    phrases.push(`Feels like ${hottest.feelsLike} at ${onTheHour(hottest.time)}`);
  }

  const sunset = Date.parse(current.sunset);
  const uv = Math.round(today?.uvIndex ?? 0);
  if (uv >= HIGH_UV && time < sunset - LOW_UV_MS) phrases.push(`UV ${uv}, ${uv >= EXTREME_UV ? 'extreme' : 'very high'}`);

  const change = today && tomorrow ? tomorrow.high - today.high : 0;
  if (Math.abs(change) >= BIG_CHANGE) phrases.push(`${Math.abs(change)} ${change < 0 ? 'colder' : 'warmer'} tomorrow`);

  if (phrases.length < 2) {
    const sunrise = Date.parse(current.sunrise);
    if (time < sunrise) phrases.push(`Sunrise ${clock(sunrise)}`);
    else if (time < sunset) phrases.push(`Sunset ${clock(sunset)}`);
    else if (tomorrow?.sunrise) phrases.push(`Sunrise ${clock(Date.parse(tomorrow.sunrise))}`);
  }
  return phrases.slice(0, 2);
}

/** "4:00 PM" as "4 PM". */
function onTheHour(time: string): string {
  return time.replace(':00', '');
}

function clock(at: number): string {
  return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TIMEZONE });
}

export function localHour(at: Date): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(at).find((part) => part.type === 'hour')?.value);
}
