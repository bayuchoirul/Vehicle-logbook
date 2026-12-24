import test from "node:test";
import assert from "node:assert/strict";

const { OPTIONAL_TRIP_COLUMNS, probeColumns, stripColumns } = await import(
  "../js/services/vehicle/columns.js"
);
const { toServiceError, unwrap } = await import("../js/services/vehicle/shared.js");

test("OPTIONAL_TRIP_COLUMNS only lists the odometer readings", () => {
  assert.deepEqual([...OPTIONAL_TRIP_COLUMNS], ["odometer_start", "odometer_end"]);
});

test("stripColumns drops only the trip columns the schema is missing", () => {
  const payload = {
    origin: "SPBU Krukut",
    destination: "Rumah Andara",
    distance_km: 94,
    odometer_start: 53914,
    odometer_end: 54008
  };

  const stripped = stripColumns(payload, OPTIONAL_TRIP_COLUMNS, new Set());
  assert.deepEqual(Object.keys(stripped).sort(), ["destination", "distance_km", "origin"]);
  assert.equal(payload.odometer_start, 53914, "the input payload must not be mutated");

  const kept = stripColumns(payload, OPTIONAL_TRIP_COLUMNS, new Set(OPTIONAL_TRIP_COLUMNS));
  assert.equal(kept.odometer_end, 54008);
});

test("probeColumns keeps a column when the probe fails for another reason", async () => {
  const supabase = {
    from: () => ({
      select: (column) => ({
        limit: async () => {
          if (column === "odometer_start") return { error: { code: "42703" } };
          if (column === "odometer_end") return { error: { message: "Failed to fetch" } };
          return { error: null };
        }
      })
    })
  };

  const supported = await probeColumns(supabase, "trips", OPTIONAL_TRIP_COLUMNS);
  assert.equal(supported.has("odometer_start"), false);
  assert.equal(supported.has("odometer_end"), true);
});

test("toServiceError turns a PostgREST object into an Error with the real cause", () => {
  const err = toServiceError({
    code: "42501",
    message: "new row violates row-level security policy for table \"trips\"",
    details: "Failing row contains (...)"
  });

  assert.ok(err instanceof Error);
  assert.match(err.message, /Akses ditolak/);
  assert.match(err.message, /row-level security/);
  assert.match(err.message, /kode 42501/);
  assert.equal(/** @type {any} */ (err).code, "42501");
});

test("toServiceError keeps an Error untouched and falls back when empty", () => {
  const original = new Error("Jarak perjalanan harus lebih dari 0 km.");
  assert.equal(toServiceError(original), original);
  assert.equal(toServiceError(null, "Gagal menyimpan.").message, "Gagal menyimpan.");
});

test("unwrap rethrows a readable Error instead of the raw PostgREST object", async () => {
  await assert.rejects(
    () => unwrap(Promise.resolve({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.trips' in the schema cache" } })),
    (err) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /schema cache PostgREST/);
      assert.match(err.message, /Could not find the table/);
      return true;
    }
  );

  assert.equal(await unwrap(Promise.resolve({ data: [{ id: "t1" }], error: null })).then((rows) => rows.length), 1);
});
