/**
 * Time/date display data model
 */

/** A birthday or anniversary, on the same date every year. */
export interface SpecialDay {
  month: number;
  day: number;
  kind: 'birthday' | 'anniversary';
  /** Ready to print, e.g. "Alex's birthday". */
  label: string;
}

export interface TimeResponse {
  viewType: 'time';
  greeting: string;
  date: string;
  dayOfWeek: string;
  time: string;
  time24h: string;
  timezone: string;
  timestamp: string;
  /** Null if they could not be read; the display then keeps the ones it has. */
  specialDays: SpecialDay[] | null;
}
