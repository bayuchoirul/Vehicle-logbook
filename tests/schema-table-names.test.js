import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const schema = readFileSync(new URL("../database/schema.sql", import.meta.url), "utf8");
const JS_ROOT = fileURLToPath(new URL("../js/", import.meta.url));

/** @returns {string[]} every .js file under js/ */
function jsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...jsFiles(full));
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

/** @returns {Map<string, number>} table name -> number of .from() call sites */
function queriedTables() {
  const counts = new Map();
  for (const file of jsFiles(JS_ROOT)) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/\.from\(\s*["']([a-z_]+)["']\s*\)/g)) {
      counts.set(match[1], (counts.get(match[1]) || 0) + 1);
    }
  }
  return counts;
}

/** @returns {Set<string>} tables declared in schema.sql */
function declaredTables() {
  const names = new Set();
  for (const match of schema.matchAll(
    /CREATE TABLE (?:IF NOT EXISTS )?public\.([a-z_]+)/g
  )) {
    names.add(match[1]);
  }
  return names;
}

test("every table the frontend queries exists in schema.sql", () => {
  const declared = declaredTables();
  const missing = [...queriedTables().keys()].filter((table) => !declared.has(table));
  assert.deepEqual(missing, [], `not declared in schema.sql: ${missing.join(", ")}`);
});

test("table names are lowercase snake_case, matching PostgREST lookups", () => {
  for (const table of queriedTables().keys()) {
    assert.match(table, /^[a-z][a-z0-9_]*$/, `unexpected table name: ${table}`);
  }
});

test("the trips table the app queries is declared with its required columns", () => {
  assert.ok(declaredTables().has("trips"));
  const block = schema.slice(
    schema.indexOf("CREATE TABLE IF NOT EXISTS public.trips"),
    schema.indexOf(");", schema.indexOf("CREATE TABLE IF NOT EXISTS public.trips"))
  );
  for (const column of ["user_id", "vehicle_id", "started_at", "origin", "destination", "distance_km"]) {
    assert.match(block, new RegExp(`\\b${column}\\b`), `trips is missing ${column}`);
  }
});

test("schema.sql reloads the PostgREST cache after schema changes", () => {
  assert.match(schema, /NOTIFY pgrst, 'reload schema';/);
});
