import test from "node:test";
import assert from "node:assert/strict";

globalThis.document = /** @type {any} */ ({
  querySelector: () => null,
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {},
    setAttribute() {},
    addEventListener() {},
    remove() {}
  }),
  body: { appendChild() {} }
});

const { ensureAdmin } = await import("../js/utils/admin-guard.js");
const { createVehiclePageState } = await import("../js/utils/page-state.js");

test("ensureAdmin lets admins through without a toast", () => {
  assert.equal(ensureAdmin(true, "ditolak"), true);
});

test("ensureAdmin blocks read-only users", () => {
  assert.equal(ensureAdmin(false, "Hanya Admin yang dapat menghapus log."), false);
});

test("createVehiclePageState returns an independent, empty state each call", () => {
  const first = createVehiclePageState();
  const second = createVehiclePageState();

  assert.equal(first.isAdmin, false);
  assert.equal(first.activeVehicleId, "");
  assert.deepEqual(first.vehicles, []);
  assert.deepEqual(first.componentRules, []);
  assert.deepEqual(first.fuelLogs, []);
  assert.deepEqual(first.maintenanceLogs, []);

  first.fuelLogs.push({
    id: "f1",
    vehicle_id: "v1",
    logged_at: "2026-12-01",
    odometer_km: 1000,
    liters: 3,
    total_cost: 45000
  });
  assert.deepEqual(second.fuelLogs, [], "state objects must not share arrays");
});
