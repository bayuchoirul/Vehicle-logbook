import test from "node:test";
import assert from "node:assert/strict";

const {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  buildBackupPayload,
  parseBackupPayload,
  summarizeBackup
} = await import("../js/utils/backup.js");

const vehicles = [
  {
    id: "v1",
    name: "Vario 160",
    vehicle_type: "matic",
    plate_number: "B 1234 XYZ",
    brand_model: "Honda Vario",
    fuel_type: "Pertamax",
    tank_capacity_liters: 5.5,
    initial_odometer_km: 12000,
    tax_due_date: "2027-03-01",
    plate_due_date: "2027-05-01",
    whatsapp_number: "628123456789"
  }
];

const fuelLogs = [
  {
    id: "f1",
    vehicle_id: "v1",
    logged_at: "2026-12-03",
    odometer_km: 13060,
    liters: 3.1,
    total_cost: 46500,
    price_per_liter: 15000,
    fuel_brand: "Pertalite",
    station_name: "Pertamina Cinere",
    is_full_tank: true
  }
];

const maintenanceLogs = [
  {
    id: "m1",
    vehicle_id: "v1",
    logged_at: "2026-12-05",
    odometer_km: 13100,
    category: "oil_change",
    title: "Ganti Oli Mesin",
    workshop_name: "AHASS",
    total_cost: 85000,
    next_due_km: 15600,
    notes: null
  }
];

test("buildBackupPayload stamps app id, schema version and counts", () => {
  const payload = buildBackupPayload({
    vehicles,
    fuelLogs,
    maintenanceLogs,
    exportedAt: "2026-12-24T03:00:00.000Z"
  });

  assert.equal(payload.app, BACKUP_APP_ID);
  assert.equal(payload.schema_version, BACKUP_SCHEMA_VERSION);
  assert.equal(payload.exported_at, "2026-12-24T03:00:00.000Z");
  assert.equal(payload.vehicles.length, 1);
  assert.equal(payload.fuel_logs.length, 1);
  assert.equal(payload.maintenance_logs.length, 1);
});

test("buildBackupPayload tolerates missing collections", () => {
  const payload = buildBackupPayload();

  assert.deepEqual(payload.vehicles, []);
  assert.deepEqual(payload.fuel_logs, []);
  assert.deepEqual(payload.maintenance_logs, []);
});

test("summarizeBackup reports counts and export date", () => {
  const payload = buildBackupPayload({
    vehicles,
    fuelLogs,
    maintenanceLogs,
    exportedAt: "2026-12-24T03:00:00.000Z"
  });

  assert.deepEqual(summarizeBackup(payload), {
    vehicles: 1,
    fuelLogs: 1,
    maintenanceLogs: 1,
    exportedAt: "2026-12-24T03:00:00.000Z"
  });
});

test("parseBackupPayload round-trips a valid backup", () => {
  const payload = buildBackupPayload({ vehicles, fuelLogs, maintenanceLogs });
  const parsed = parseBackupPayload(JSON.stringify(payload));

  assert.equal(parsed.schema_version, BACKUP_SCHEMA_VERSION);
  assert.equal(parsed.vehicles[0].id, "v1");
  assert.equal(parsed.fuel_logs[0].id, "f1");
  assert.equal(parsed.maintenance_logs[0].id, "m1");
});

test("parseBackupPayload drops logs whose vehicle is missing", () => {
  const payload = buildBackupPayload({
    vehicles,
    fuelLogs: [...fuelLogs, { ...fuelLogs[0], id: "f2", vehicle_id: "ghost" }],
    maintenanceLogs
  });

  const parsed = parseBackupPayload(JSON.stringify(payload));

  assert.deepEqual(
    parsed.fuel_logs.map((log) => log.id),
    ["f1"]
  );
});

test("parseBackupPayload rejects malformed input with Indonesian messages", () => {
  assert.throws(() => parseBackupPayload("bukan json"), /bukan JSON yang valid/);
  assert.throws(() => parseBackupPayload("[]"), /Struktur file backup tidak dikenali/);
  assert.throws(
    () => parseBackupPayload(JSON.stringify({ app: "other-app", schema_version: 1 })),
    /bukan backup Vehicle Logbook/
  );
  assert.throws(
    () => parseBackupPayload(JSON.stringify({ app: BACKUP_APP_ID, schema_version: 0 })),
    /Versi skema backup tidak dikenali/
  );
  assert.throws(
    () =>
      parseBackupPayload(
        JSON.stringify({ app: BACKUP_APP_ID, schema_version: BACKUP_SCHEMA_VERSION + 1 })
      ),
    /versi aplikasi yang lebih baru/
  );
  assert.throws(
    () =>
      parseBackupPayload(
        JSON.stringify({ app: BACKUP_APP_ID, schema_version: 1, vehicles: [] })
      ),
    /tidak berisi kendaraan/
  );
});

test("buildBackupFilename uses the export date", () => {
  assert.equal(
    buildBackupFilename("2026-12-24T03:00:00.000Z"),
    "vehicle-logbook-backup-2026-12-24.json"
  );
  assert.equal(buildBackupFilename(""), "vehicle-logbook-backup-backup.json");
});
