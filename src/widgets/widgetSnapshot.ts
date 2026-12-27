import type { DisplayUnit, Moment } from "@/features/moments/domain/moment";
import {
  formatMomentInUnit,
  formatMomentUnitName,
  formatDurationRows,
  formatSinceUntilLabel,
  type CountableMoment,
} from "@/features/moments/domain/momentFormatters";

import { WIDGET_PLACEHOLDER_HINT_ANDROID } from "./widgetConstants";

const PLACEHOLDER_BG = "#1C2127";

export type WidgetSnapshot = {
  title: string;
  primary: string;
  primaryUnit: string;
  subLabel: string;
  sinceUntil: string;
  /**
   * What the numbers above are counted from. The widget counts again with these
   * while the app is closed. Snapshots from version 1.0.0 do not have them.
   */
  targetDateTime?: string | null;
  displayUnit?: DisplayUnit | null;
  backgroundColor: string;
  /** iOS: filename of the widget image inside the App Group container. */
  backgroundImageName: string | null;
  /** Android: absolute file:// URI of the downscaled widget image. */
  backgroundImageUri: string | null;
  /** Android: width/height of the widget image, for aspect-correct cover cropping. */
  backgroundImageAspect: number | null;
  refreshIntervalSeconds: number;
};

export type WidgetPayload = {
  configured: boolean;
  momentId: string | null;
  snapshot: WidgetSnapshot;
};

export const WIDGET_PLACEHOLDER_SNAPSHOT: WidgetSnapshot = {
  title: "Moment Tracker",
  primary: "",
  primaryUnit: "",
  subLabel: "",
  sinceUntil: WIDGET_PLACEHOLDER_HINT_ANDROID,
  backgroundColor: PLACEHOLDER_BG,
  backgroundImageName: null,
  backgroundImageUri: null,
  backgroundImageAspect: null,
  refreshIntervalSeconds: 3600,
};

export function buildPlaceholderPayload(): WidgetPayload {
  return {
    configured: false,
    momentId: null,
    snapshot: WIDGET_PLACEHOLDER_SNAPSHOT,
  };
}

function widgetRefreshSeconds(moment: CountableMoment, now: Date): number {
  const isAuto = moment.displayUnit === "auto";
  if (isAuto) {
    const target = new Date(moment.targetDateTime);
    const totalMs = Math.abs(now.getTime() - target.getTime());
    if (totalMs < 3_600_000) return 60;      // showing minutes → refresh every minute
    if (totalMs < 86_400_000) return 300;    // showing hours → every 5 min
    return 900;                               // showing days+ → every 15 min
  }
  switch (moment.displayUnit) {
    case "seconds":
    case "minutes": return 60;
    case "hours": return 300;
    default: return 900;
  }
}

type WidgetText = Pick<
  WidgetSnapshot,
  "primary" | "primaryUnit" | "subLabel" | "sinceUntil"
>;

/** The counted texts. Same rules in ios/MomentTrackerWidget/MomentClock.swift. */
export function buildWidgetText(
  moment: CountableMoment,
  now: Date = new Date(),
): WidgetText {
  const sinceUntil = formatSinceUntilLabel(moment, now);
  // Widgets refresh at most about once a minute, so seconds would always look
  // stale. Minutes is the smallest unit shown; seconds stay in the app only.
  const unit =
    moment.displayUnit === "seconds" ? "minutes" : moment.displayUnit;
  // Never show "0 minutes" — round up to a meaningful "1".
  const atLeastOneMinute = {
    primary: "1",
    primaryUnit: "Minute",
    subLabel: "",
    sinceUntil,
  };

  if (unit === "auto") {
    const rows = formatDurationRows(moment, now, [
      "years",
      "months",
      "weeks",
      "days",
      "hours",
      "minutes",
    ]);
    if (rows.length === 0) return atLeastOneMinute;
    return {
      primary: rows[0].value,
      primaryUnit: rows[0].unit,
      subLabel: rows
        .slice(1, 3)
        .map((r) => `${r.value} ${r.unit.toLowerCase()}`)
        .join(", "),
      sinceUntil,
    };
  }

  const primary = formatMomentInUnit(moment, now, unit);
  if (unit === "minutes" && primary === "0") return atLeastOneMinute;
  return {
    primary,
    primaryUnit: formatMomentUnitName(moment, now, unit),
    subLabel: "",
    sinceUntil,
  };
}

export function buildWidgetSnapshot(
  moment: Moment,
  now: Date = new Date(),
): WidgetSnapshot {
  return {
    title: moment.title,
    ...buildWidgetText(moment, now),
    targetDateTime: moment.targetDateTime,
    displayUnit: moment.displayUnit,
    backgroundColor: moment.accentColor,
    backgroundImageName: null,
    backgroundImageUri: null,
    backgroundImageAspect: null,
    refreshIntervalSeconds: widgetRefreshSeconds(moment, now),
  };
}

/** Counts a stored snapshot again, for a widget that is drawn without the app. */
export function recountPayload(
  payload: WidgetPayload,
  now: Date = new Date(),
): WidgetPayload {
  const { targetDateTime, displayUnit } = payload.snapshot;
  if (!targetDateTime || !displayUnit) return payload;
  return {
    ...payload,
    snapshot: {
      ...payload.snapshot,
      ...buildWidgetText({ targetDateTime, displayUnit }, now),
    },
  };
}

export function buildMomentPayload(
  moment: Moment,
  now: Date = new Date(),
): WidgetPayload {
  return {
    configured: true,
    momentId: moment.id,
    snapshot: buildWidgetSnapshot(moment, now),
  };
}

/** iOS WidgetKit decodes a flat JSON object (not nested under `snapshot`). */
export type IosWidgetSnapshotJson = {
  configured: boolean;
  momentId: string | null;
} & WidgetSnapshot;

export function payloadToIosJson(payload: WidgetPayload): string {
  const ios: IosWidgetSnapshotJson = {
    configured: payload.configured,
    momentId: payload.momentId,
    ...payload.snapshot,
  };
  return JSON.stringify(ios);
}
