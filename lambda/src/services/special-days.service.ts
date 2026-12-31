import { SpecialDay } from '../models/time';
import { getSecret } from './secrets.service';
import { logger } from '../utils/logger';

/**
 * Birthdays and anniversaries for the calendar screen.
 *
 * This repo is public, so the names and dates are not in it: they are a JSON
 * list in SSM Parameter Store (see "Birthdays and anniversaries" in
 * README.md). Nothing here may log a name.
 */

const KINDS = ['birthday', 'anniversary'];

/** Reads the stored list. Entries that make no sense are left out. */
export function parseSpecialDays(json: string): SpecialDay[] {
  const entries = JSON.parse(json);
  if (!Array.isArray(entries)) throw new Error('The special days are not a list');

  const days: SpecialDay[] = [];
  for (const entry of entries) {
    const match = /^(\d{2})-(\d{2})$/.exec(entry?.date);
    const month = Number(match?.[1]);
    const day = Number(match?.[2]);
    // 2028 is a leap year, so February 29 is accepted
    const real = match && new Date(Date.UTC(2028, month - 1, day)).getUTCMonth() === month - 1 && day > 0;
    if (!real || typeof entry.name !== 'string' || !entry.name.trim() || !KINDS.includes(entry.kind)) continue;

    days.push({ month, day, kind: entry.kind, label: label(entry.name.trim(), entry.kind) });
  }
  if (days.length < entries.length) {
    logger.warn('Some special days were left out', { leftOut: entries.length - days.length });
  }
  return days;
}

function label(name: string, kind: SpecialDay['kind']): string {
  if (kind === 'anniversary') return name;
  return `${name}'s birthday`;
}

/** The ones that fall on the day it is in this time zone. */
export function specialDaysOn(days: SpecialDay[], now: Date, timeZone: string): SpecialDay[] {
  const month = Number(now.toLocaleDateString('en-US', { month: 'numeric', timeZone }));
  const day = Number(now.toLocaleDateString('en-US', { day: 'numeric', timeZone }));
  return days.filter((special) => special.month === month && special.day === day);
}

/**
 * The special days, or null if they could not be read. Null tells the display
 * to keep the ones it has, where an empty list would clear them.
 */
export async function getSpecialDays(): Promise<SpecialDay[] | null> {
  try {
    return parseSpecialDays(await getSecret(process.env.SPECIAL_DAYS_PARAM || ''));
  } catch (error) {
    // Not the error itself: a JSON error message quotes the text it failed on
    logger.warn('Special days are unavailable', { reason: (error as Error).name });
    return null;
  }
}
