import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

/**
 * Guards the single SQL source of truth (`database/schema.sql`). A missing
 * table, column, grant, or RLS toggle only shows up as a runtime failure in
 * the browser, so the schema invariants are asserted here instead.
 */

const schema = readFileSync(new URL("../database/schema.sql", import.meta.url), "utf8");

/**
 * Recursively collects every `.sql` file under a directory URL.
 *
 * @param {URL} dirUrl
 * @returns {string[]}
 */
function findSqlFiles(dirUrl) {
  const results = [];
  for (const entry of readdirSync(dirUrl, { withFileTypes: true })) {
    const nextUrl = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dirUrl);
    if (entry.isDirectory()) results.push(...findSqlFiles(nextUrl));
    else if (entry.name.endsWith(".sql")) results.push(entry.name);
  }
  return results;
}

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

test("database directory contains the schema, both RLS fixes and the diagnostic", () => {
  const sqlFiles = findSqlFiles(new URL("../database/", import.meta.url));
  assert.deepEqual(sqlFiles, [
    "diagnose-rls.sql",
    "fix-rls-owner-write.sql",
    "fix-trips-rls.sql",
    "schema.sql"
  ]);
});

test("schema.sql creates every table the app queries", () => {
  for (const table of [
    "vehicles",
    "fuel_logs",
    "maintenance_logs",
    "trips",
    "fuel_prices",
    "vehicle_component_rules",
    "reminder_dispatch_log"
  ]) {
    assert.match(
      schema,
      new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`),
      `schema.sql is missing public.${table}`
    );
  }
  assert.doesNotMatch(schema, /DROP TABLE/i);
});

test("schema.sql creates the trips table with every column the dialog writes", () => {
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
  assert.match(schema, /CREATE POLICY "trips_insert_own" ON public\.trips/);
  assert.match(schema, /CREATE POLICY "trips_update_own" ON public\.trips/);
  assert.match(schema, /CREATE POLICY "trips_delete_own" ON public\.trips/);
});

test("schema.sql declares no inline FK to public.vehicles", () => {
  assert.deepEqual(unguardedReferences(schema, "vehicles"), []);
  assert.match(schema, /to_regclass\(pair\.parent_table\) IS NULL/);
});

test("schema.sql keeps no BEGIN/COMMIT inside the file", () => {
  assert.doesNotMatch(schema, /^\s*BEGIN\s*;/im);
  assert.doesNotMatch(schema, /^\s*COMMIT\s*;/im);
});

test("schema.sql makes seed and data sections fail-soft", () => {
  const handlers = schema.match(/EXCEPTION WHEN OTHERS THEN/g) || [];
  assert.ok(handlers.length >= 4, `expected >=4 EXCEPTION handlers, got ${handlers.length}`);
  assert.match(schema, /RAISE NOTICE 'Seed harga BBM dilewati: %', SQLERRM;/);
});

test("schema.sql creates public.trips before anything that can abort the run", () => {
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

test("schema.sql reloads PostgREST config and schema cache", () => {
  const schemaReloads = schema.match(/NOTIFY pgrst, 'reload schema';/g) || [];
  const configReloads = schema.match(/NOTIFY pgrst, 'reload config';/g) || [];
  assert.ok(schemaReloads.length >= 3, `expected >=3 schema reloads, got ${schemaReloads.length}`);
  assert.ok(configReloads.length >= 2, `expected >=2 config reloads, got ${configReloads.length}`);
});

test("schema.sql grants trips to every role PostgREST builds its cache from", () => {
  assert.match(schema, /TO anon, authenticated, service_role/);
  assert.match(schema, /ALTER DEFAULT PRIVILEGES IN SCHEMA public/);
  assert.match(schema, /has_table_privilege\(role_name, 'public\.trips', 'SELECT'\)/);
});

test("schema.sql avoids duplicate inline UNIQUE on reminder_dispatch_log", () => {
  const blockMatch = schema.match(
    /CREATE TABLE IF NOT EXISTS public\.reminder_dispatch_log\s*\(([\s\S]*?)\);/
  );
  assert.ok(blockMatch, "reminder_dispatch_log table definition missing");
  assert.doesNotMatch(blockMatch[1], /\bUNIQUE\s*\(/i);
  assert.match(schema, /reminder_dispatch_log_vehicle_kind_due_stage_channel_key/);
});
