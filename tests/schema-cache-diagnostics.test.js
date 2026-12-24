import test from "node:test";
import assert from "node:assert/strict";

const { describeSchemaCacheMismatch, inspectExposedTables, projectRefFromUrl } = await import(
  "../js/services/vehicle/diagnostics.js"
);

/**
 * PGRST205 has two causes that look identical in the dialog: a stale cache, or
 * the app talking to a different Supabase project than the SQL editor. The
 * diagnostic reads PostgREST's own OpenAPI document to tell them apart.
 */

test("projectRefFromUrl extracts the Supabase project ref", () => {
  assert.equal(projectRefFromUrl("https://abcdefghijklmno.supabase.co"), "abcdefghijklmno");
  assert.equal(projectRefFromUrl("https://abcdefghijklmno.supabase.co/"), "abcdefghijklmno");
  assert.equal(projectRefFromUrl("not a url"), "");
});

test("inspectExposedTables lists the tables PostgREST exposes", async () => {
  const fetchImpl = async (url) => {
    assert.match(String(url), /\/rest\/v1\/$/);
    return {
      ok: true,
      json: async () => ({
        paths: {
          "/": {},
          "/trips": { get: {} },
          "/trips/{id}": { get: {} },
          "/vehicles": { get: {} }
        }
      })
    };
  };

  const info = await inspectExposedTables(
    { supabaseUrl: "https://ref123.supabase.co", supabaseKey: "anon" },
    { fetchImpl }
  );

  assert.equal(info.ok, true);
  assert.equal(info.projectRef, "ref123");
  assert.deepEqual(info.exposedTables.sort(), ["trips", "vehicles"]);
});

test("inspectExposedTables reports a missing credential instead of throwing", async () => {
  const info = await inspectExposedTables({});
  assert.equal(info.ok, false);
  assert.match(info.error || "", /kredensial/);
});

test("describeSchemaCacheMismatch stays silent when trips is exposed", () => {
  const detail = describeSchemaCacheMismatch(
    { ok: true, projectRef: "ref123", exposedTables: ["trips", "vehicles"] },
    "trips"
  );
  assert.equal(detail, "");
});

test("describeSchemaCacheMismatch names the project when trips is absent", () => {
  const detail = describeSchemaCacheMismatch(
    { ok: true, projectRef: "ref123", exposedTables: ["vehicles"] },
    "trips"
  );
  assert.match(detail, /proyek ref123/);
  assert.match(detail, /tidak mengekspos tabel "trips"/);
  assert.match(detail, /NOTIFY pgrst/);
});
