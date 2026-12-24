import test from "node:test";
import assert from "node:assert/strict";

const { isSchemaCacheError, toServiceError, withSchemaCacheRetry } = await import(
  "../js/services/vehicle/shared.js"
);

/**
 * PostgREST answers PGRST205 for a table that already exists in Postgres when
 * its schema cache is stale. These tests pin the retry that turns that into a
 * successful save instead of a failed dialog.
 */

test("isSchemaCacheError recognises PGRST205 and schema-cache wording", () => {
  assert.equal(isSchemaCacheError({ code: "PGRST205" }), true);
  assert.equal(
    isSchemaCacheError({
      message: "Could not find the table 'public.trips' in the schema cache"
    }),
    true
  );
  assert.equal(isSchemaCacheError({ code: "42501", message: "permission denied" }), false);
  assert.equal(isSchemaCacheError(null), false);
});

test("withSchemaCacheRetry retries once and returns the data", async () => {
  let calls = 0;
  const data = await withSchemaCacheRetry(
    async () => {
      calls += 1;
      if (calls === 1) {
        return { data: null, error: { code: "PGRST205", message: "schema cache" } };
      }
      return { data: { id: "t1" }, error: null };
    },
    { delays: [1] }
  );

  assert.equal(calls, 2);
  assert.deepEqual(data, { id: "t1" });
});

test("withSchemaCacheRetry gives up after the last attempt with a readable error", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      withSchemaCacheRetry(
        async () => {
          calls += 1;
          return { data: null, error: { code: "PGRST205", message: "schema cache" } };
        },
        { attempts: 2, delays: [1] }
      ),
    (err) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /schema cache PostgREST/);
      assert.match(err.message, /NOTIFY pgrst/);
      return true;
    }
  );
  assert.equal(calls, 2);
});

test("withSchemaCacheRetry does not retry unrelated errors", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      withSchemaCacheRetry(
        async () => {
          calls += 1;
          return { data: null, error: { code: "42501", message: "permission denied" } };
        },
        { delays: [1] }
      ),
    /Akses ditolak/
  );
  assert.equal(calls, 1);
});

test("the PGRST205 hint points at the schema cache, not at re-running schema.sql", () => {
  const message = toServiceError({ code: "PGRST205", message: "schema cache" }).message;
  assert.match(message, /schema cache PostgREST/);
  assert.match(message, /NOTIFY pgrst/);
  assert.doesNotMatch(message, /Jalankan database\/schema\.sql/);
});
