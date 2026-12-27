import assert from "node:assert/strict";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test } from "node:test";
import type * as SQLite from "expo-sqlite";
import {
  MomentRepository,
  type MomentInput,
} from "../src/features/moments/data/momentRepository";
import { runMigrations } from "../src/shared/persistence/migrations";

/** The few expo-sqlite calls the repository makes, on Node's own SQLite. */
async function openDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = new DatabaseSync(":memory:");
  const adapter = {
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, args: SQLInputValue[] = []) =>
      db.prepare(sql).run(...args),
    getFirstAsync: async (sql: string, args: SQLInputValue[] = []) =>
      db.prepare(sql).get(...args) ?? null,
    getAllAsync: async (sql: string, args: SQLInputValue[] = []) =>
      db.prepare(sql).all(...args),
  } as unknown as SQLite.SQLiteDatabase;
  await runMigrations(adapter);
  return adapter;
}

const input: MomentInput = {
  title: "Quit smoking",
  targetDateTime: "2026-01-01T08:00:00.000Z",
  mode: "since",
  categoryId: "cat-test",
  backgroundType: "solid",
  backgroundValue: { kind: "solid", color: "#112233" },
  accentColor: "#112233",
  displayUnit: "days",
  reminder: { kind: "before", value: 1, unit: "days" },
};

async function savedMoment() {
  const db = await openDatabase();
  await db.runAsync(
    "INSERT INTO categories (id, title, color_hex) VALUES (?, ?, ?)",
    ["cat-test", "Test", "#ffffff"],
  );
  const moments = new MomentRepository(db);
  return { moments, id: (await moments.create(input)).id };
}

test("a moment can be moved out of its category", async () => {
  const { moments, id } = await savedMoment();
  await moments.update(id, { categoryId: null });
  assert.equal((await moments.getById(id))?.categoryId, null);
});

test("fields that are left out of an update keep their value", async () => {
  const { moments, id } = await savedMoment();
  await moments.update(id, { title: "Smoke free" });
  const saved = await moments.getById(id);
  assert.equal(saved?.title, "Smoke free");
  assert.equal(saved?.categoryId, "cat-test");
  assert.deepEqual(saved?.reminder, input.reminder);
});

test("a reminder can be switched off", async () => {
  const { moments, id } = await savedMoment();
  await moments.update(id, { reminder: null });
  assert.equal((await moments.getById(id))?.reminder, null);
});
