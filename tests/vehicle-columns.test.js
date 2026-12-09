import test from "node:test";
import assert from "node:assert/strict";

const {
  OPTIONAL_VEHICLE_COLUMNS,
  isUndefinedColumnError,
  stripUnsupportedColumns
} = await import("../js/services/vehicle/columns.js");

test("isUndefinedColumnError recognises PostgREST and Postgres codes", () => {
  assert.equal(isUndefinedColumnError({ code: "42703" }), true);
  assert.equal(isUndefinedColumnError({ code: "PGRST204" }), true);
  assert.equal(
    isUndefinedColumnError({
      code: "42703",
      message: "column vehicles.whatsapp_number does not exist"
    }),
    true
  );
  assert.equal(
    isUndefinedColumnError({ message: 'column "whatsapp_number" does not exist' }),
    true
  );
});

test("isUndefinedColumnError ignores unrelated failures", () => {
  assert.equal(isUndefinedColumnError(null), false);
  assert.equal(isUndefinedColumnError(undefined), false);
  assert.equal(isUndefinedColumnError({ code: "23514", message: "check constraint" }), false);
  assert.equal(isUndefinedColumnError({ code: "PGRST116", message: "0 rows" }), false);
  assert.equal(isUndefinedColumnError({ message: "Failed to fetch" }), false);
});

test("stripUnsupportedColumns drops only the missing optional columns", () => {
  const payload = {
    name: "Honda Vario 110 FI eSP",
    vehicle_type: "matic",
    plate_number: "B 1234 XYZ",
    brand_model: null,
    whatsapp_number: "081234567890"
  };

  const stripped = stripUnsupportedColumns(payload, new Set());
  assert.deepEqual(Object.keys(stripped).sort(), [
    "brand_model",
    "name",
    "plate_number",
    "vehicle_type"
  ]);
  assert.equal("whatsapp_number" in stripped, false);

  // The original payload must not be mutated.
  assert.equal(payload.whatsapp_number, "081234567890");
});

test("stripUnsupportedColumns keeps the column when the schema has it", () => {
  const payload = { name: "Vario", whatsapp_number: "081234567890" };
  const kept = stripUnsupportedColumns(payload, new Set(OPTIONAL_VEHICLE_COLUMNS));

  assert.equal(kept.whatsapp_number, "081234567890");
  assert.equal(kept.name, "Vario");
});

test("stripUnsupportedColumns accepts an array of supported columns", () => {
  const payload = { name: "Vario", whatsapp_number: "081234567890" };

  assert.equal("whatsapp_number" in stripUnsupportedColumns(payload, []), false);
  assert.equal(
    stripUnsupportedColumns(payload, ["whatsapp_number"]).whatsapp_number,
    "081234567890"
  );
});

test("optional column list stays limited to whatsapp_number", () => {
  assert.deepEqual([...OPTIONAL_VEHICLE_COLUMNS], ["whatsapp_number"]);
});
