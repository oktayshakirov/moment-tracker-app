import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  startOfDay,
} from "date-fns";
import type { DisplayUnit } from "./moment";

/**
 * How the time between a moment and now is counted. The iOS widget counts by
 * itself while the app is closed, with the same rules in Swift:
 * ios/MomentTrackerWidget/MomentClock.swift. Change both together.
 */

export type FixedDisplayUnit = Exclude<DisplayUnit, "auto">;

export type SpanParts = Record<FixedDisplayUnit, number>;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Full calendar months. 31 Jan to 28 Feb is one month, as February ends there. */
export function fullMonthsBetween(start: Date, end: Date): number {
  const months = differenceInCalendarMonths(end, start);
  return addMonths(start, months) > end ? months - 1 : months;
}

/** Full days by the local clock, so a day with a time change is still one day. */
export function fullDaysBetween(start: Date, end: Date): number {
  const days = differenceInCalendarDays(end, start);
  return addDays(start, days) > end ? days - 1 : days;
}

/** The span split into its largest parts: "1 year, 2 months, 3 weeks, …". */
export function splitSpan(start: Date, end: Date): SpanParts {
  const totalMonths = fullMonthsBetween(start, end);
  const afterMonths = addMonths(start, totalMonths);
  const totalDays = fullDaysBetween(afterMonths, end);
  const rest = end.getTime() - addDays(afterMonths, totalDays).getTime();
  return {
    years: Math.floor(totalMonths / 12),
    months: totalMonths % 12,
    weeks: Math.floor(totalDays / 7),
    days: totalDays % 7,
    hours: Math.floor(rest / HOUR),
    minutes: Math.floor((rest % HOUR) / MINUTE),
    seconds: Math.floor((rest % MINUTE) / SECOND),
  };
}

/**
 * The span in one unit, rounded down. A countdown in days or longer compares
 * dates only: the evening before, the event is "1 day" away, not "0 days".
 */
export function countSpan(
  target: Date,
  now: Date,
  unit: FixedDisplayUnit,
): number {
  const isPast = target.getTime() <= now.getTime();
  const ms = Math.abs(now.getTime() - target.getTime());
  switch (unit) {
    case "seconds":
      return Math.floor(ms / SECOND);
    case "minutes":
      return Math.floor(ms / MINUTE);
    case "hours":
      return Math.floor(ms / HOUR);
  }

  const start = isPast ? target : startOfDay(now);
  const end = isPast ? now : startOfDay(target);
  switch (unit) {
    case "days":
      return fullDaysBetween(start, end);
    case "weeks":
      return Math.floor(fullDaysBetween(start, end) / 7);
    case "months":
      return fullMonthsBetween(start, end);
    case "years":
      return Math.floor(fullMonthsBetween(start, end) / 12);
  }
}

const UNIT_NAMES: Record<FixedDisplayUnit, [one: string, many: string]> = {
  seconds: ["Second", "Seconds"],
  minutes: ["Minute", "Minutes"],
  hours: ["Hour", "Hours"],
  days: ["Day", "Days"],
  weeks: ["Week", "Weeks"],
  months: ["Month", "Months"],
  years: ["Year", "Years"],
};

export function unitName(unit: FixedDisplayUnit, count: number): string {
  return UNIT_NAMES[unit][count === 1 ? 0 : 1];
}
