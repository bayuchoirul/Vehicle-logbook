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
const bootstrap = readFileSync(
  new URL("../database/migrations/2026-12-24-bootstrap-all-tables.sql", import.meta.url),
  "utf8"
);

/**
 * Splits a SQL file into its `DO $$ ... $$` blocks, recording whether each one
 * is guarded by `to_regclass()`.
 *
 * @param {string} sql
 */
function doBlocks(sql) {
  const lines = sql.split(/\r?\n/);
  const blocks = [];
  let open = null;
  lines.forEach((line, i) => {
    const code = line.replace(/--.*$/, "");
    if (/DO\s*\$\$/.test(code) && open === null) open = i;
    else if (/^\s*\$\$\s*;?\s*$/.test(code) && open !== null) {
      const body = lines.slice(open, i + 1).join("\n");
      blocks.push({ start: open, end: i, guarded: /to_regclass\(/.test(body) });
      open = null;
    }
  });
  return { lines, blocks };
}

/**
 * Returns the 1-based line numbers of `REFERENCES public.<table>` statements
 * that are not inside a `to_regclass()`-guarded DO block.
 *
 * @param {string} sql
 * @param {string} table
 */
function unguardedReferences(sql, table) {
  const { lines, blocks } = doBlocks(sql);
  const offenders = [];
  lines.forEach((line, i) => {
    const code = line.replace(/--.*$/, "");
    if (!new RegExp(`REFERENCES\\s+public\\.${table}\\s*\\(`, "i").test(code)) return;
    const block = blocks.find((b) => i > b.start && i < b.end);
    if (block && block.guarded) return;
    offenders.push(i + 1);
  });
  return offenders;
}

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
  assert.deepEqual(unguardedReferences(migration, "vehicles"), []);
  assert.match(migration, /trips_vehicle_id_fkey/);
  assert.match(migration, /to_regclass\('auth\.users'\) IS NOT NULL/);
});

test("the bootstrap script creates every table the app queries", () => {
  for (const table of [
    "vehicles",
    "fuel_logs",
    "maintenance_logs",
    "trips",
    "fuel_prices",
    "vehicle_component_rules"
  ]) {
    assert.match(
      bootstrap,
      new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`),
      `bootstrap is missing public.${table}`
    );
  }
});

test("the bootstrap script has no unguarded FK to public.vehicles", () => {
  assert.deepEqual(unguardedReferences(bootstrap, "vehicles"), []);
  assert.match(bootstrap, /to_regclass\(pair\.parent_table\) IS NULL/);
});

test("the bootstrap script reloads the PostgREST schema cache", () => {
  assert.match(bootstrap, /NOTIFY pgrst, 'reload schema';/);
  assert.match(bootstrap, /ALTER TABLE public\.trips ENABLE ROW LEVEL SECURITY;/);
  assert.match(bootstrap, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.trips TO authenticated;/);
  assert.doesNotMatch(bootstrap, /DROP TABLE/i);
});

test("schema.sql declares no inline FK to public.vehicles", () => {
  assert.deepEqual(unguardedReferences(schema, "vehicles"), []);
  assert.match(schema, /to_regclass\(pair\.parent_table\) IS NULL/);
});

test("schema.sql keeps no BEGIN/COMMIT inside the file", () => {
  // The SQL editor already wraps the run in a transaction; a nested BEGIN only
  // warns and makes the rollback boundary ambiguous.
  assert.doesNotMatch(schema, /^\s*BEGIN\s*;/im);
  assert.doesNotMatch(schema, /^\s*COMMIT\s*;/im);
});

test("schema.sql makes seed and data sections fail-soft", () => {
  const handlers = schema.match(/EXCEPTION WHEN OTHERS THEN/g) || [];
  assert.ok(handlers.length >= 4, `expected >=4 EXCEPTION handlers, got ${handlers.length}`);
  assert.match(schema, /RAISE NOTICE 'Seed harga BBM dilewati: %', SQLERRM;/);
});

test("schema.sql creates public.trips before anything that can abort the run", () => {
  // CREATE EXTENSION needs superuser rights. When it ran first, a permission
  // failure aborted the whole script and public.trips was never created, which
  // is exactly the PGRST205 the user kept hitting.
  const lines = schema.split(/\r?\n/);
  const tripsLine = lines.findIndex((l) =>
    /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.trips/i.test(l.replace(/--.*$/, "").trim())
  );
  const extLine = lines.findIndex((l) =>
    /CREATE\s+EXTENSION/i.test(l.replace(/--.*$/, "").trim())
  );

  assert.ok(tripsLine >= 0, "public.trips is never created");
  assert.ok(extLine >= 0, "CREATE EXTENSION is missing");
  assert.ok(
    tripsLine < extLine,
    `public.trips (line ${tripsLine + 1}) must come before CREATE EXTENSION (line ${extLine + 1})`
  );
});

test("schema.sql wraps CREATE EXTENSION in an exception handler", () => {
  assert.match(schema, /EXCEPTION WHEN OTHERS THEN\s*\n\s*RAISE NOTICE 'Ekstensi pgcrypto dilewati/);
});

test("schema.sql fails loudly when public.trips is still missing", () => {
  assert.match(schema, /IF to_regclass\('public\.trips'\) IS NULL THEN/);
  assert.match(schema, /RAISE EXCEPTION/);
  assert.match(schema, /Verifikasi OK: public\.trips ada dengan % kolom\./);
});

test("schema.sql reloads the PostgREST cache right after trips and at the end", () => {
  const reloads = schema.match(/NOTIFY pgrst, 'reload schema';/g) || [];
  assert.ok(reloads.length >= 3, `expected >=3 reloads, got ${reloads.length}`);
});

test("schema.sql grants trips to every role PostgREST builds its cache from", () => {
  // PostgREST builds the schema cache as `authenticator`, which only sees a
  // table when anon / authenticated / service_role holds a privilege on it.
  // Granting only `authenticated` left public.trips out of the cache, so the
  // API kept answering PGRST205 while the table existed in Postgres.
  assert.match(schema, /TO anon, authenticated, service_role/);
  assert.match(schema, /ALTER DEFAULT PRIVILEGES IN SCHEMA public/);
  assert.match(schema, /has_table_privilege\(role_name, 'public\.trips', 'SELECT'\)/);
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
