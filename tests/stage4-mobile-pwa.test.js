import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { summarizeVehicleTelemetry } from "../js/utils/metrics.js";
import { parseNumericInput, validateNumericInput } from "../js/utils/format.js";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

const vehicle = /** @type {any} */ ({
  id: "v1",
  name: "Vario 110 Esp",
  fuel_type: "Pertamax",
  tank_capacity_liters: 3.7,
  initial_odometer_km: 53000
});

const fuelLogs = /** @type {any} */ ([
  {
    id: "f1",
    logged_at: "2026-12-01",
    odometer_km: 53100,
    liters: 3.5,
    total_cost: 50000,
    fuel_brand: "Pertamax",
    is_full_tank: true
  },
  {
    id: "f2",
    logged_at: "2026-12-10",
    odometer_km: 53450,
    liters: 3.6,
    total_cost: 52000,
    fuel_brand: "Pertamax",
    is_full_tank: true
  }
]);

test("telemetry derives km/L and fuel cost per km from full-tank segments", () => {
  const t = summarizeVehicleTelemetry(vehicle, fuelLogs, [], "2026-12-25");
  assert.equal(t.totalFuelCost, 102000);
  assert.equal(t.trackedDistance, 450);
  assert.ok(Math.abs(t.fuelCostPerKm - 102000 / 450) < 0.01, "fuel cost per km");
  assert.ok(Math.abs(t.avgKmPerLiter - 350 / 3.6) < 0.01, "km per liter");
});

test("telemetry reports no cost per km when no distance is tracked", () => {
  const t = summarizeVehicleTelemetry(vehicle, [], [], "2026-12-25");
  assert.equal(t.fuelCostPerKm, null);
  assert.equal(t.avgKmPerLiter, null);
});

test("parseNumericInput survives the edge cases a phone keyboard produces", () => {
  const cases = /** @type {[string, number][]} */ ([
    ["3,7", 3.7],
    ["3.7", 3.7],
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["Rp 53.000", 53000],
    ["", 0],
    ["   ", 0],
    ["abc", 0],
    ["0", 0],
    ["-5", -5]
  ]);
  for (const [input, expected] of cases) {
    assert.equal(parseNumericInput(input, 0), expected, `input ${JSON.stringify(input)}`);
  }
});

test("validateNumericInput rejects empty, NaN, negative and meaningless zero", () => {
  for (const bad of ["", "abc", "-1", "0"]) {
    const result = validateNumericInput(bad, { label: "Liter" });
    assert.equal(result.ok, false, `input ${JSON.stringify(bad)} should be rejected`);
    assert.ok(result.error, "a rejection must carry a message");
  }
  assert.equal(validateNumericInput("3,7", { label: "Liter" }).ok, true);
});

test("every numeric field declares an inputmode", () => {
  for (const page of ["index.html", "logs.html"]) {
    const html = read(page);
    const numbers = [...html.matchAll(/<input[^>]*type="number"[^>]*>/g)].map((m) => m[0]);
    assert.ok(numbers.length > 0, `${page} has no numeric inputs`);
    for (const input of numbers) {
      assert.match(input, /inputmode="(numeric|decimal)"/, `${page}: ${input.slice(0, 90)}`);
    }
  }
});

test("odometer fields use numeric and money fields use decimal", () => {
  const html = read("index.html");
  const byId = (id) => {
    const match = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`));
    assert.ok(match, `missing #${id}`);
    return match[0];
  };
  for (const id of ["fuel-odometer", "maint-odometer", "trip-odo-start", "trip-odo-end"]) {
    assert.match(byId(id), /inputmode="numeric"/, id);
  }
  for (const id of ["fuel-price", "fuel-total", "maint-total", "trip-distance"]) {
    assert.match(byId(id), /inputmode="decimal"/, id);
  }
});

test("the bottom tab bar reserves the safe-area inset and 44px targets", () => {
  const css = read("src/input.css");
  assert.match(css, /\.mobile-tabbar\s*\{[^}]*env\(safe-area-inset-bottom/);
  assert.match(css, /\.mobile-tabbar-spacer\s*\{[^}]*env\(safe-area-inset-bottom/);

  for (const page of ["index.html", "logs.html", "components.html"]) {
    const html = read(page);
    assert.match(html, /class="mobile-tabbar fixed/, `${page} has no tab bar`);
    assert.match(html, /mobile-tabbar-spacer/, `${page} does not reserve tab bar space`);
    const targets = [...html.matchAll(/<a[^>]*min-h-\[44px\][^>]*>/g)];
    assert.equal(targets.length, 3, `${page} should have three 44px tab targets`);
    assert.match(html, /aria-current="page"/, `${page} marks no active tab`);
  }
});

test("the manifest declares installable 192 and 512 icons plus a maskable one", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  const sizes = manifest.icons.map((/** @type {any} */ icon) => icon.sizes);
  assert.ok(sizes.includes("192x192"), "missing 192x192");
  assert.ok(sizes.includes("512x512"), "missing 512x512");
  assert.ok(
    manifest.icons.some((/** @type {any} */ icon) => icon.purpose === "maskable"),
    "missing maskable icon"
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./index.html");
});

test("the service worker cache name is versioned so stale code is dropped", () => {
  const sw = read("sw.js");
  const match = sw.match(/const CACHE_NAME = "vehicle-logbook-shell-v(\d+)"/);
  assert.ok(match, "cache name is not versioned");
  assert.ok(Number(match[1]) >= 31, "cache version must be bumped for this release");
  assert.match(sw, /caches\.delete/, "old caches are never deleted");
  assert.match(sw, /self\.skipWaiting\(\)/);
  assert.match(sw, /self\.clients\.claim\(\)/);
});
