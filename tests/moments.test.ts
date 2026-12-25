import assert from "node:assert/strict";
import { test } from "node:test";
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
    { value: "1", unit: "Years" },
    { value: "5", unit: "Minutes" },
  ]);
});

test("the number and its words are split for the big display", () => {
  assert.deepEqual(splitLeadingNumber("1,204 days"), { leading: "1,204", trailing: "days" });
  assert.deepEqual(splitLeadingNumber("soon"), { leading: "", trailing: "soon" });
});
