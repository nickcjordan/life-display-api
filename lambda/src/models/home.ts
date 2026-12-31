/**
 * The home dashboard: one small response holding everything the display's
 * default screen shows, so the device makes a single request.
 */

import { SpecialDay } from './time';

export interface HomeResponse {
  viewType: 'home';
  date: HomeDate;
  /**
   * Birthdays and anniversaries that fall today, usually none. Null if they
   * could not be read. The display works out holidays itself.
   */
  today: SpecialDay[] | null;
  /** null when the weather provider could not be reached. */
  weather: HomeWeather | null;
  /** Empty when the news provider could not be reached. */
  headlines: HomeHeadline[];
  /**
   * Changes only when something the screen shows changes. The device
   * compares it with the last one it drew to decide whether to redraw.
   * It does not cover `time` or `timestamp`.
   */
  contentHash: string;
  /** Local time the response was built, e.g. "3:07 PM". */
  time: string;
  /** The same moment as an ISO 8601 UTC timestamp. */
  timestamp: string;
}

export interface HomeDate {
  dayOfWeek: string; // "Tuesday"
  monthDay: string; // "December 29"
}

export interface HomeWeather {
  location: string;
  temperature: number;
  feelsLike: number;
  condition: string;
  icon: string;
  high: number;
  low: number;
  /** Chance of rain or snow today, 0-100. */
  rainChance: number;
  windSpeed: number;
  /** One or two short phrases on what matters today, most useful first: "Rain from 4 PM". */
  highlights: string[];
  /** The first official weather alert in force or still to come, or null. */
  alert: HomeAlert | null;
  /** The next twelve hours in two-hour steps. */
  hours: HomeHour[];
  tomorrow: HomeDay | null;
}

export interface HomeAlert {
  event: string; // "Winter Storm Warning"
  until: string; // "until 6:00 PM" or "until Wed 6:00 AM"
}

export interface HomeHour {
  time: string; // "5 PM"
  temperature: number;
  icon: string;
  /** Highest chance of rain or snow in the two hours this step covers. */
  rainChance: number;
}

export interface HomeDay {
  dayOfWeek: string;
  high: number;
  low: number;
  condition: string;
  icon: string;
  rainChance: number;
}

export interface HomeHeadline {
  title: string;
  source: string;
  publishedAt: string;
}
