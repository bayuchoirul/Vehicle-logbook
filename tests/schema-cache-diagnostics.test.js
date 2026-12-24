import test from "node:test";
import assert from "node:assert/strict";

const { describeSchemaCacheMismatch, probeTableExposure, projectRefFromUrl } = await import(
  "../js/services/vehicle/diagnostics.js"
);

/**
 * PGRST205 has three causes that look identical in the dialog: a stale cache, a
 * different Supabase project, or an unauthenticated request. The probe maps the
 * HTTP status onto one of them instead of asking for OpenAPI (which answered
 * HTTP 401 and told us nothing).
 */

const CREDS = { supabaseUrl: "https://ref123.supabase.co", supabaseKey: "anon-key" };

/**
 * @param {{ ok?: boolean, status?: number, body?: any, throws?: string }} spec
 */
function fakeFetch(spec) {
  return async () => {
    if (spec.throws) throw new Error(spec.throws);
    return {
      ok: spec.ok ?? false,
      status: spec.status ?? 500,
      json: async () => spec.body ?? {}
    };
  };
}

test("projectRefFromUrl extracts the Supabase project ref", () => {
  assert.equal(projectRefFromUrl("https://abcdefghijklmno.supabase.co"), "abcdefghijklmno");
  assert.equal(projectRefFromUrl("https://abcdefghijklmno.supabase.co/"), "abcdefghijklmno");
  assert.equal(projectRefFromUrl("not a url"), "");
});

test("probeTableExposure reports exposed when the select succeeds", async () => {
  const probe = await probeTableExposure(CREDS, "trips", {
    fetchImpl: fakeFetch({ ok: true, status: 200 })
  });
  assert.equal(probe.status, "exposed");
  assert.equal(probe.projectRef, "ref123");
  assert.equal(describeSchemaCacheMismatch(probe, "trips"), "");
});

test("probeTableExposure reports missing on PGRST205", async () => {
  const probe = await probeTableExposure(CREDS, "trips", {
    fetchImpl: fakeFetch({ status: 404, body: { code: "PGRST205" } })
  });
  assert.equal(probe.status, "missing");
  assert.equal(probe.code, "PGRST205");
  assert.match(describeSchemaCacheMismatch(probe, "trips"), /NOTIFY pgrst/);
});

test("probeTableExposure reports unauthorized on HTTP 401 instead of failing", async () => {
  const probe = await probeTableExposure(CREDS, "trips", {
    fetchImpl: fakeFetch({ status: 401 })
  });
  assert.equal(probe.status, "unauthorized");
  assert.equal(probe.httpStatus, 401);

  const detail = describeSchemaCacheMismatch(probe, "trips");
  assert.match(detail, /HTTP 401/);
  assert.match(detail, /masuk ulang/);
  assert.doesNotMatch(detail, /Diagnostik gagal/);
});

test("probeTableExposure sends the session token, not just the anon key", async () => {
  /** @type {{ url: string, headers: Record<string, string> } | null} */
  let seen = null;
  await probeTableExposure(CREDS, "trips", {
    accessToken: "session-jwt",
    fetchImpl: async (url, init) => {
      seen = { url: String(url), headers: init.headers };
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });

  assert.ok(seen, "fetch was not called");
  const captured = /** @type {{ url: string, headers: Record<string, string> }} */ (seen);
  assert.match(captured.url, /\/rest\/v1\/trips\?select=id&limit=0$/);
  assert.equal(captured.headers.Authorization, "Bearer session-jwt");
  assert.equal(captured.headers.apikey, "anon-key");
});

test("probeTableExposure reports unknown when the network fails", async () => {
  const probe = await probeTableExposure(CREDS, "trips", {
    fetchImpl: fakeFetch({ throws: "Failed to fetch" })
  });
  assert.equal(probe.status, "unknown");
  assert.match(describeSchemaCacheMismatch(probe, "trips"), /tidak dapat disimpulkan/);
});

test("probeTableExposure reports unknown without credentials", async () => {
  const probe = await probeTableExposure({}, "trips");
  assert.equal(probe.status, "unknown");
  assert.match(probe.error || "", /kredensial/);
});
