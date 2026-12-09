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
    click() {}
  }),
  body: { appendChild() {} }
});

const { buildCacheKey, buildSparklinePath, renderFuelConsumptionBody } = await import(
  "../js/controllers/dashboard/fuel-consumption.js"
);

function report(overrides = {}) {
  return {
    summary: {
      fills: 4,
      full_tank_fills: 4,
      partial_fills: 0,
      total_liters: 37,
      total_cost: 370000,
      avg_liters_per_fill: 9.25,
      avg_cost_per_fill: 92500,
      avg_price_per_liter: 10000,
      price_per_liter_min: 10000,
      price_per_liter_max: 10000
    },
    efficiency: {
      sample_segments: 3,
      km_per_liter: 33.333,
      km_per_liter_last: 37.5,
      km_per_liter_best: 37.5,
      km_per_liter_worst: 30,
      km_per_liter_median: 33.333,
      km_per_liter_stdev: 3.1,
      liters_per_100km: 3,
      confidence: "medium"
    },
    trend: {
      direction: "improving",
      slope_per_segment: 2.08,
      change_pct: 12.5,
      r_squared: 0.98,
      sample_segments: 3
    },
    cost: {
      total_distance_km: 900,
      total_segment_cost: 270000,
      cost_per_km: 300,
      cost_per_100km: 30000,
      cost_per_month: 135000,
      cost_per_day: 4500
    },
    segments: [
      {
        start_date: "2026-10-01",
        end_date: "2026-10-10",
        start_odometer: 1000,
        end_odometer: 1300,
        distance_km: 300,
        liters: 9,
        km_per_liter: 33.333,
        liters_per_100km: 3,
        cost: 90000,
        cost_per_km: 300,
        price_per_liter: 10000,
        brand: "Pertalite",
        station_name: null
      },
      {
        start_date: "2026-10-10",
        end_date: "2026-10-20",
        start_odometer: 1300,
        end_odometer: 1600,
        distance_km: 300,
        liters: 10,
        km_per_liter: 30,
        liters_per_100km: 3.33,
        cost: 100000,
        cost_per_km: 333.33,
        price_per_liter: 10000,
        brand: "Pertalite",
        station_name: null
      },
      {
        start_date: "2026-10-20",
        end_date: "2026-11-02",
        start_odometer: 1600,
        end_odometer: 1900,
        distance_km: 300,
        liters: 8,
        km_per_liter: 37.5,
        liters_per_100km: 2.67,
        cost: 80000,
        cost_per_km: 266.67,
        price_per_liter: 10000,
        brand: "Pertamax",
        station_name: null
      }
    ],
    monthly: [
      { month: "2026-10", label: "Okt 2026", liters: 29, cost: 290000, fills: 3, distance_km: 600, km_per_liter: 31.58, cost_per_km: 483.33 },
      { month: "2026-11", label: "Nov 2026", liters: 8, cost: 80000, fills: 1, distance_km: 300, km_per_liter: 37.5, cost_per_km: 266.67 }
    ],
    brands: [
      { brand: "Pertamax", segments: 1, distance_km: 300, liters: 8, cost: 80000, km_per_liter: 37.5, price_per_liter: 10000 },
      { brand: "Pertalite", segments: 2, distance_km: 600, liters: 19, cost: 190000, km_per_liter: 31.579, price_per_liter: 10000 }
    ],
    projection: {
      tank_capacity_liters: 5,
      estimated_range_km: 166.7,
      avg_monthly_cost: 185000,
      avg_monthly_distance_km: 450,
      avg_monthly_liters: 18.5,
      estimated_yearly_cost: 2220000
    },
    insights: [
      { level: "good", title: "Efisiensi membaik", detail: "Tren naik 12.5% dari segmen pertama ke terakhir." },
      { level: "info", title: "Jarak satu tangki ~167 km", detail: "Perhitungan dari tangki 5.0 L." }
    ],
    meta: {
      generated_at: "2026-12-06T00:00:00+00:00",
      reference_date: "2026-12-06",
      engine: "python",
      fuel_logs: 4,
      segments: 3
    },
    ...overrides
  };
}

test("buildSparklinePath maps values into a proportional polyline", () => {
  const path = buildSparklinePath([10, 20, 30], 100, 40);

  assert.match(path, /^M0\.0,/);
  assert.equal((path.match(/L/g) || []).length, 2);
  assert.equal((path.match(/M/g) || []).length, 1);

  const ys = [...path.matchAll(/,([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(ys[0] > ys[1] && ys[1] > ys[2], "higher values must sit higher on the chart");
});

test("buildSparklinePath returns an empty string without values", () => {
  assert.equal(buildSparklinePath([]), "");
});

test("buildCacheKey is stable for identical logs and changes when a log changes", () => {
  const logs = [
    { id: "a", vehicle_id: "v1", logged_at: "2026-10-01", odometer_km: 1000, liters: 10, total_cost: 100000 },
    { id: "b", vehicle_id: "v1", logged_at: "2026-10-10", odometer_km: 1300, liters: 9, total_cost: 90000 }
  ];

  const first = buildCacheKey("v1", logs);
  const reordered = buildCacheKey("v1", [logs[1], logs[0]]);
  assert.equal(first, reordered, "order must not change the key");

  const changed = buildCacheKey("v1", [{ ...logs[0], liters: 11 }, logs[1]]);
  assert.notEqual(first, changed);

  assert.notEqual(buildCacheKey("v1", logs), buildCacheKey("v2", logs));
});

test("renderFuelConsumptionBody shows efficiency, cost and confidence", () => {
  const html = renderFuelConsumptionBody(report());

  assert.match(html, /33,33/);
  assert.match(html, /km\/L/);
  assert.match(html, /3,00 L\/100 km/);
  assert.match(html, /Akurasi sedang/);
  assert.match(html, /3 segmen/);
  assert.match(html, /Membaik/);
  assert.match(html, /\+12,5%/);
});

test("renderFuelConsumptionBody renders monthly, brand, insight and segment rows", () => {
  const html = renderFuelConsumptionBody(report());

  assert.match(html, /Okt 2026/);
  assert.match(html, /Nov 2026/);
  assert.match(html, /Pertamax/);
  assert.match(html, /Pertalite/);
  assert.match(html, /37,50 km\/L/);
  assert.match(html, /Efisiensi membaik/);
  assert.match(html, /Jarak satu tangki ~167 km/);
  assert.match(html, /2 Nov 2026/);
  assert.match(html, /Ringkasan Segmen Full-to-Full/);
  assert.doesNotMatch(html, /<table/);
  assert.match(html, /167 km/);
});

test("renderFuelConsumptionBody degrades gracefully without segments", () => {
  const empty = report({
    efficiency: {
      sample_segments: 0,
      km_per_liter: null,
      km_per_liter_last: null,
      km_per_liter_best: null,
      km_per_liter_worst: null,
      km_per_liter_median: null,
      km_per_liter_stdev: null,
      liters_per_100km: null,
      confidence: "none"
    },
    trend: { direction: "insufficient-data", slope_per_segment: null, change_pct: null, r_squared: null, sample_segments: 0 },
    segments: [],
    monthly: [],
    brands: [],
    insights: [],
    projection: {
      tank_capacity_liters: null,
      estimated_range_km: null,
      avg_monthly_cost: null,
      avg_monthly_distance_km: null,
      avg_monthly_liters: null,
      estimated_yearly_cost: null
    }
  });

  const html = renderFuelConsumptionBody(empty);

  assert.match(html, /Butuh dua full tank/);
  assert.match(html, /Belum ada data/);
  assert.match(html, /Belum ada segmen full-to-full/);
  assert.match(html, /Belum ada data bulanan/);
  assert.match(html, /Belum ada temuan/);
  assert.doesNotMatch(html, /NaN/);
  assert.doesNotMatch(html, /undefined/);
});
