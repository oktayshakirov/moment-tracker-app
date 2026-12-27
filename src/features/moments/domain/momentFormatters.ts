import type { DisplayUnit, Moment, MomentMode } from "./moment";
import {
  countSpan,
  splitSpan,
  unitName,
  type FixedDisplayUnit,
} from "./momentSpan";

export type { FixedDisplayUnit } from "./momentSpan";

/** All a moment needs to be counted; the widget keeps only these two. */
export type CountableMoment = Pick<Moment, "targetDateTime" | "displayUnit">;

/** Past or present target → count up (since); future → countdown (until). */
export function modeFromTargetDate(
  target: Date,
  now: Date = new Date(),
): MomentMode {
  return target.getTime() <= now.getTime() ? "since" : "until";
}

export function parseMomentDate(m: CountableMoment): Date {
  return new Date(m.targetDateTime);
}

/** UI label: target in past or now → "Since"; future → "Until". */
export function formatSinceUntilLabel(
  m: CountableMoment,
  now: Date = new Date(),
): string {
  return modeFromTargetDate(parseMomentDate(m), now) === "since"
    ? "Since"
    : "Until";
}

const SHORT_UNIT_NAMES: Record<FixedDisplayUnit, [one: string, many: string]> =
  {
    seconds: ["sec", "sec"],
    minutes: ["min", "min"],
    hours: ["hr", "hrs"],
    days: ["day", "days"],
    weeks: ["wk", "wks"],
    months: ["mo", "mos"],
    years: ["yr", "yrs"],
  };

export type DurationDisplayVariant = "compact" | "full";
export type DurationRow = { value: string; unit: string };

function unitWord(n: number, singular: string, plural: string): string {
  return `${n.toLocaleString()} ${n === 1 ? singular : plural}`;
}

function orderedDurationParts(m: CountableMoment, now: Date) {
  const target = parseMomentDate(m);
  const start = target <= now ? target : now;
  const end = target <= now ? now : target;
  return {
    totalMs: end.getTime() - start.getTime(),
    ...splitSpan(start, end),
  };
}

/** Calendar-based compound phrase for `displayUnit === 'auto'`. */
export function formatAutoCompoundDuration(
  m: CountableMoment,
  now: Date,
  variant: DurationDisplayVariant,
): string {
  const { totalMs, years, months, weeks, days, hours, minutes, seconds } =
    orderedDurationParts(m, now);

  if (totalMs <= 0) {
    return "0 seconds";
  }

  const maxParts = variant === "compact" ? 3 : 6;

  if (totalMs < 60_000) {
    return unitWord(Math.floor(totalMs / 1000), "second", "seconds");
  }

  if (totalMs < 86_400_000) {
    if (totalMs < 3_600_000) {
      const mins = Math.floor(totalMs / 60_000);
      const secs = Math.floor((totalMs % 60_000) / 1000);
      const parts = [unitWord(mins, "minute", "minutes")];
      if (secs > 0) parts.push(unitWord(secs, "second", "seconds"));
      return parts.join(" ");
    }
    const hrs = Math.floor(totalMs / 3_600_000);
    const mins = Math.floor((totalMs % 3_600_000) / 60_000);
    const parts = [unitWord(hrs, "hour", "hours")];
    if (mins > 0) parts.push(unitWord(mins, "minute", "minutes"));
    return parts.join(" ");
  }

  const pieces: string[] = [];
  if (years > 0) pieces.push(unitWord(years, "year", "years"));
  if (months > 0) pieces.push(unitWord(months, "month", "months"));
  if (weeks > 0) pieces.push(unitWord(weeks, "week", "weeks"));
  if (days > 0) pieces.push(unitWord(days, "day", "days"));
  if (hours > 0) pieces.push(unitWord(hours, "hour", "hours"));
  if (minutes > 0) pieces.push(unitWord(minutes, "minute", "minutes"));

  if (seconds > 0 && totalMs < 7 * 86_400_000) {
    pieces.push(unitWord(seconds, "second", "seconds"));
  }

  if (pieces.length === 0) {
    return unitWord(Math.floor(totalMs / 1000), "second", "seconds");
  }

  return pieces.slice(0, maxParts).join(" ");
}

const ROW_UNITS: FixedDisplayUnit[] = [
  "years",
  "months",
  "weeks",
  "days",
  "hours",
  "minutes",
  "seconds",
];

export function formatDurationRows(
  m: CountableMoment,
  now: Date = new Date(),
  units: FixedDisplayUnit[] = ROW_UNITS,
): DurationRow[] {
  const parts = orderedDurationParts(m, now);
  return units
    .filter((unit) => parts[unit] > 0)
    .map((unit) => ({
      value: parts[unit].toLocaleString(),
      unit: unitName(unit, parts[unit]),
    }));
}

/** The span between a moment and now, in one fixed unit. */
export function formatMomentInUnit(
  m: CountableMoment,
  now: Date,
  unit: FixedDisplayUnit,
): string {
  return countSpan(parseMomentDate(m), now, unit).toLocaleString();
}

/** "Day" or "Days", to go with formatMomentInUnit. */
export function formatMomentUnitName(
  m: CountableMoment,
  now: Date,
  unit: FixedDisplayUnit,
): string {
  return unitName(unit, countSpan(parseMomentDate(m), now, unit));
}

/** Primary line for list/detail: compound words when auto, else numeric value only. */
export function formatMomentPrimaryDisplay(
  m: CountableMoment,
  now: Date,
  variant: DurationDisplayVariant,
): string {
  if (m.displayUnit === "auto") {
    return formatAutoCompoundDuration(m, now, variant);
  }
  return formatMomentInUnit(m, now, m.displayUnit);
}

/** Short label for fixed units; `null` when automatic (label is embedded in primary). */
export function formatMomentUnitLabel(
  m: CountableMoment,
  now: Date,
): string | null {
  if (m.displayUnit === "auto") return null;
  const count = countSpan(parseMomentDate(m), now, m.displayUnit);
  return SHORT_UNIT_NAMES[m.displayUnit][count === 1 ? 0 : 1];
}

/** Next fire time for live ticker based on display unit */
export function getTickerIntervalMs(
  unit: DisplayUnit,
  moment?: CountableMoment,
): number {
  if (unit === "auto" && moment) {
    const now = new Date();
    const target = parseMomentDate(moment);
    const start = target <= now ? target : now;
    const end = target <= now ? now : target;
    const totalMs = end.getTime() - start.getTime();
    if (totalMs < 60_000) return 250;
    if (totalMs < 3_600_000) return 1000;
    if (totalMs < 86_400_000) return 5000;
    return 60_000;
  }

  switch (unit) {
    case "auto":
      return 1000;
    case "seconds":
      return 250;
    case "minutes":
      return 1000;
    case "hours":
      return 5000;
    case "days":
    case "weeks":
    case "months":
    case "years":
      return 60_000;
    default: {
      const _exhaustive: never = unit;
      return _exhaustive;
    }
  }
}
