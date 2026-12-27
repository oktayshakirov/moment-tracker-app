import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildMomentPayload,
  buildWidgetText,
  recountPayload,
} from "../src/widgets/widgetSnapshot";
import type { DisplayUnit, Moment } from "../src/features/moments/domain/moment";
import {
  formatDurationRows,
  formatMomentPrimaryDisplay,
  formatSinceUntilLabel,
} from "../src/features/moments/domain/momentFormatters";
import { splitLeadingNumber } from "../src/features/moments/domain/splitLeadingNumber";

function moment(target: string, displayUnit: DisplayUnit = "auto"): Moment {
  return {
    id: "m1",
    title: "Test",
    targetDateTime: target,
    mode: "since",
    categoryId: null,
    backgroundType: "solid",
    backgroundValue: { kind: "solid", color: "#000000" },
    accentColor: "#ffffff",
    displayUnit,
    reminder: null,
    createdAt: target,
    updatedAt: target,
  };
}
const show = (target: string, now: string, unit?: DisplayUnit) =>
  formatMomentPrimaryDisplay(moment(target, unit), new Date(now), "compact");

test("a first anniversary counts as one year and twelve months", () => {
  assert.equal(show("2025-01-01T10:00", "2026-01-01T10:00", "years"), "1");
  assert.equal(show("2025-01-01T10:00", "2026-01-01T10:00", "months"), "12");
  assert.equal(show("2025-01-01T10:00", "2026-01-01T09:59", "years"), "0");
});

test("a short month is still a month", () => {
  assert.equal(show("2026-02-01T10:00", "2026-03-01T10:00", "months"), "1");
});

test("countdowns use the same calendar", () => {
  assert.equal(show("2028-06-01T10:00", "2026-06-01T10:00", "years"), "2");
  assert.equal(show("2026-09-01T10:00", "2026-06-01T10:00", "months"), "3");
});

test("days, weeks and hours count full units", () => {
  assert.equal(show("2026-06-01T10:00", "2026-06-15T09:00", "days"), "13");
  assert.equal(show("2026-06-01T10:00", "2026-06-15T10:00", "weeks"), "2");
  assert.equal(show("2026-06-01T10:00", "2026-06-02T12:30", "hours"), "26");
});

test("automatic text names the largest parts and uses the singular", () => {
  assert.equal(show("2024-05-01T10:00", "2026-06-09T10:00"), "2 years 1 month 1 week");
  assert.equal(show("2026-06-01T10:00", "2026-06-01T11:01"), "1 hour 1 minute");
  assert.equal(show("2026-06-01T10:00:00", "2026-06-01T10:00:01"), "1 second");
  assert.equal(show("2026-06-01T10:00", "2026-06-01T10:00"), "0 seconds");
});

test("the label switches when the date passes", () => {
  const m = moment("2026-06-01T10:00");
  assert.equal(formatSinceUntilLabel(m, new Date("2026-06-01T09:59")), "Until");
  assert.equal(formatSinceUntilLabel(m, new Date("2026-06-01T10:00")), "Since");
});

test("empty parts are left out of the detail rows", () => {
  const rows = formatDurationRows(moment("2025-06-01T10:00"), new Date("2026-06-01T10:05"));
  assert.deepEqual(rows, [
    { value: "1", unit: "Year" },
    { value: "5", unit: "Minutes" },
  ]);
});

test("the number and its words are split for the big display", () => {
  assert.deepEqual(splitLeadingNumber("1,204 days"), { leading: "1,204", trailing: "days" });
  assert.deepEqual(splitLeadingNumber("soon"), { leading: "", trailing: "soon" });
});

test("a countdown in days compares dates, not clock times", () => {
  // Set late in the evening for the same day next year: people count 365
  assert.equal(show("2027-12-26T22:20", "2026-12-26T22:21", "days"), "365");
  assert.equal(show("2027-12-26T22:20", "2026-12-26T22:21", "months"), "12");
  assert.equal(show("2027-12-26T22:20", "2026-12-26T22:21", "years"), "1");
  // The evening before is one day away, the day itself is zero
  assert.equal(show("2026-07-02T08:00", "2026-07-01T23:00", "days"), "1");
  assert.equal(show("2026-07-02T08:00", "2026-07-02T07:00", "days"), "0");
  // Counting up still needs the full day
  assert.equal(show("2026-07-01T23:00", "2026-07-02T08:00", "days"), "0");
});

test("the widget says one day, not one days", () => {
  const text = (target: string, now: string, displayUnit: DisplayUnit) =>
    buildWidgetText({ targetDateTime: target, displayUnit }, new Date(now));
  assert.equal(text("2026-06-01T10:00", "2026-06-02T10:00", "days").primaryUnit, "Day");
  assert.equal(text("2026-06-01T10:00", "2026-06-03T10:00", "days").primaryUnit, "Days");
  assert.deepEqual(text("2026-06-01T10:00", "2026-07-02T11:00", "auto"), {
    primary: "1",
    primaryUnit: "Month",
    subLabel: "1 day, 1 hour",
    sinceUntil: "Since",
  });
  assert.equal(text("2026-06-01T10:00", "2026-06-01T10:00", "seconds").primary, "1");
});

test("a stored widget text counts on without the app", () => {
  const stored = buildMomentPayload(
    moment("2026-06-10T10:00", "days"),
    new Date("2026-06-01T10:00"),
  );
  assert.equal(stored.snapshot.primary, "9");
  const later = recountPayload(stored, new Date("2026-06-08T09:00"));
  assert.equal(later.snapshot.primary, "2");
  assert.equal(later.snapshot.title, "Test");
  const passed = recountPayload(stored, new Date("2026-06-12T10:00"));
  assert.equal(passed.snapshot.sinceUntil, "Since");
  // Written by version 1.0.0, without the date: stays as it was stored
  const old = { ...stored, snapshot: { ...stored.snapshot, targetDateTime: undefined } };
  assert.equal(recountPayload(old, new Date("2026-06-08T09:00")).snapshot.primary, "9");
});
