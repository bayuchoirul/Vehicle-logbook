import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Guards the SQL that the "Catat Perjalanan" feature depends on. A missing
 * table, column, or RLS toggle only shows up as a runtime insert failure in the
 * browser, so the schema is asserted here instead.
 */

const schema = readFileSync(new URL("../database/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(
  new URL("../database/migrations/2026-12-24-trips-table.sql", import.meta.url),
  "utf8"
);

test("schema.sql creates the trips table with every column the dialog writes", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.trips/);
  for (const column of [
    "user_id",
    "vehicle_id",
    "started_at",
    "origin",
    "destination",
    "distance_km",
    "odometer_start",
    "odometer_end",
    "notes",
    "created_at"
  ]) {
    assert.match(
      schema,
      new RegExp(`ALTER TABLE public\\.trips ADD COLUMN IF NOT EXISTS ${column}\\b`),
      `schema.sql is missing the trips.${column} column`
    );
  }
});

test("schema.sql enables row level security on trips", () => {
  assert.match(schema, /ALTER TABLE public\.trips ENABLE ROW LEVEL SECURITY;/);
});

test("schema.sql defines the trips read and admin-write policies", () => {
  assert.match(schema, /CREATE POLICY "trips_select_policy" ON public\.trips/);
  assert.match(schema, /CREATE POLICY "trips_admin_write_policy" ON public\.trips/);
});

test("the trips migration is idempotent and reloads the PostgREST cache", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.trips/);
  assert.match(migration, /ALTER TABLE public\.trips ENABLE ROW LEVEL SECURITY;/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.trips TO authenticated;/);
  assert.match(migration, /NOTIFY pgrst, 'reload schema';/);
  assert.doesNotMatch(migration, /DROP TABLE/i);
});

test("every trips FK to public.vehicles is guarded by to_regclass", () => {
  // A bare `REFERENCES public.vehicles(id)` fails with 42P01 on a database where
  // schema.sql has not been applied yet — exactly how the first version broke.
  const lines = migration.split(/\r?\n/);
  const blocks = [];
  let open = null;
  lines.forEach((line, i) => {
    const code = line.replace(/--.*$/, "");
    if (/DO\s*\$\$/.test(code) && open === null) open = i;
    else if (/^\s*\$\$\s*;?\s*$/.test(code) && open !== null) {
      blocks.push({ start: open, end: i });
      open = null;
    }
  });

  const unguarded = [];
  lines.forEach((line, i) => {
    const code = line.replace(/--.*$/, "");
    if (!/REFERENCES\s+public\.vehicles\s*\(/i.test(code)) return;
    const block = blocks.find((b) => i > b.start && i < b.end);
    const guarded =
      block &&
      /to_regclass\('public\.vehicles'\)\s+IS\s+NOT\s+NULL/i.test(
        lines.slice(block.start, block.end + 1).join("\n")
      );
    if (!guarded) unguarded.push(i + 1);
  });

  assert.deepEqual(unguarded, [], "unguarded REFERENCES public.vehicles found");
  assert.match(migration, /trips_vehicle_id_fkey/);
  assert.match(migration, /to_regclass\('auth\.users'\) IS NOT NULL/);
});

test("the trips migration never hard-references a table that may not exist", () => {
  // A plain `REFERENCES public.vehicles(id)` fails with 42P01 on an empty
  // database, which is exactly how the first version of this migration broke.
  assert.doesNotMatch(
    migration,
    /ADD COLUMN IF NOT EXISTS \w+ UUID REFERENCES public\.vehicles/i
  );
  assert.doesNotMatch(migration, /vehicle_id UUID NOT NULL REFERENCES public\.vehicles/i);
  assert.match(migration, /to_regclass\('public\.vehicles'\) IS NOT NULL/);
  assert.match(migration, /to_regclass\('auth\.users'\) IS NOT NULL/);
  assert.match(migration, /trips_vehicle_id_fkey/);
});
