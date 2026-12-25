import assert from "node:assert/strict";
import { test } from "node:test";
import type { Moment, Reminder } from "../src/features/moments/domain/moment";
import {
  milestoneNotificationBody,
  upcomingMilestones,
} from "../src/features/reminders/milestones";
import {
  computeReminderTrigger,
  describeReminder,
  describeReminderSchedule,
} from "../src/features/reminders/reminderTrigger";

const moment = (targetDateTime: string) => ({ targetDateTime }) as Moment;
const weekBefore: Reminder = { kind: "before", value: 1, unit: "weeks" };
const at = (iso: string) => new Date(iso);

test("a reminder before a future date fires once, on time", () => {
  assert.deepEqual(
    computeReminderTrigger(moment("2026-06-15T09:00"), weekBefore, at("2026-06-01T00:00")),
    { type: "date", date: at("2026-06-08T09:00") },
  );
});

test("a reminder whose time has passed cannot be scheduled", () => {
  const late = at("2026-06-14T00:00");
  assert.equal(computeReminderTrigger(moment("2026-06-15T09:00"), weekBefore, late), null);
  assert.equal(describeReminderSchedule(moment("2026-06-15T09:00"), weekBefore, late), null);
});

test("a past date reminds before its next anniversary", () => {
  assert.deepEqual(
    computeReminderTrigger(moment("2020-06-15T09:00"), weekBefore, at("2026-06-01T00:00")),
    { type: "date", date: at("2026-06-08T09:00") },
  );
  // Three days before the anniversary it is too late for this year.
  assert.deepEqual(
    computeReminderTrigger(moment("2020-06-15T09:00"), weekBefore, at("2026-06-12T00:00")),
    { type: "date", date: at("2027-06-08T09:00") },
  );
});

test("a 29 February date is kept in every kind of year", () => {
  const dayBefore: Reminder = { kind: "before", value: 1, unit: "days" };
  const leapDay = moment("2024-02-29T09:00");
  assert.deepEqual(computeReminderTrigger(leapDay, dayBefore, at("2026-06-01T00:00")), {
    type: "date",
    date: at("2027-02-27T09:00"),
  });
  assert.deepEqual(computeReminderTrigger(leapDay, dayBefore, at("2027-06-01T00:00")), {
    type: "date",
    date: at("2028-02-28T09:00"),
  });
});

test("repeating reminders keep the time of day", () => {
  const sunday = moment("2026-06-14T18:30");
  const every = (interval: "day" | "week" | "month" | "year"): Reminder => ({
    kind: "repeat",
    interval,
  });
  assert.deepEqual(computeReminderTrigger(sunday, every("day")), {
    type: "daily", hour: 18, minute: 30,
  });
  assert.deepEqual(computeReminderTrigger(sunday, every("week")), {
    type: "weekly", weekday: 1, hour: 18, minute: 30,
  });
  assert.deepEqual(computeReminderTrigger(sunday, every("year")), {
    type: "yearly", month: 5, day: 14, hour: 18, minute: 30,
  });
});

test("milestones come soonest first and never lie in the past", () => {
  const now = at("2026-04-05T00:00");
  const list = upcomingMilestones(moment("2026-01-01T12:00"), now, 4);
  assert.deepEqual(list.map((m) => m.label), ["100 days", "180 days", "200 days", "250 days"]);
  assert.ok(list.every((m) => m.date > now));
});

test("old dates still get anniversaries", () => {
  const [next] = upcomingMilestones(moment("1960-03-10T12:00"), at("2026-01-01T00:00"), 1);
  assert.equal(next?.label, "66 years");
});

test("a broken date gives no milestones instead of a crash", () => {
  assert.deepEqual(upcomingMilestones(moment("nonsense")), []);
});

test("texts read naturally", () => {
  assert.equal(describeReminder({ kind: "before", value: 1, unit: "days" }), "1 day before");
  assert.equal(describeReminder({ kind: "before", value: 3, unit: "weeks" }), "3 weeks before");
  const milestone = { date: new Date(), label: "100 days" };
  assert.equal(milestoneNotificationBody(milestone, "  "), "🎉 100 days today!");
  assert.equal(milestoneNotificationBody(milestone, "Cake!"), "🎉 100 days — Cake!");
});
