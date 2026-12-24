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

const { buildChartGeometry, renderTrendChart, renderFuelConsumptionBody } = await import(
  "../js/controllers/dashboard/fuel-consumption.js"
);

const segments = [
  {
    start_date: "2026-10-01",
    end_date: "2026-10-10",
    distance_km: 300,
    liters: 9,
    km_per_liter: 33.333,
    cost: 90000,
    cost_per_km: 300,
    brand: "Pertalite"
  },
  {
    start_date: "2026-10-10",
    end_date: "2026-10-20",
    distance_km: 300,
    liters: 10,
    km_per_liter: 30,
    cost: 100000,
    cost_per_km: 333.33,
    brand: "Pertalite"
  },
  {
    start_date: "2026-10-20",
    end_date: "2026-11-02",
    distance_km: 300,
    liters: 8,
    km_per_liter: 37.5,
    cost: 80000,
    cost_per_km: 266.67,
    brand: "Pertamax"
  }
];

function advancedReport(overrides = {}) {
  return {
    summary: {
      fills: 4,
      full_tank_fills: 4,
      partial_fills: 0,
      total_liters: 37,
      total_cost: 370000,
      avg_price_per_liter: 10000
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
    segments,
    monthly: [
      {
        month: "2026-10",
        label: "Okt 2026",
        liters: 29,
        cost: 290000,
        fills: 3,
        distance_km: 600,
        km_per_liter: 31.58,
        cost_per_km: 483.33,
        delta_pct: null
      },
      {
        month: "2026-11",
        label: "Nov 2026",
        liters: 8,
        cost: 80000,
        fills: 1,
        distance_km: 300,
        km_per_liter: 37.5,
        cost_per_km: 266.67,
        delta_pct: 18.75
      }
    ],
    brands: [
      {
        brand: "Pertamax",
        segments: 1,
        distance_km: 300,
        liters: 8,
        cost: 80000,
        km_per_liter: 37.5,
        price_per_liter: 10000
      },
      {
        brand: "Pertalite",
        segments: 2,
        distance_km: 600,
        liters: 19,
        cost: 190000,
        km_per_liter: 31.579,
        price_per_liter: 10000
      }
    ],
    distribution: {
      buckets: [
        { label: "<30", low: null, high: 30, count: 0 },
        { label: "30–35", low: 30, high: 35, count: 2 },
        { label: "35–40", low: 35, high: 40, count: 1 },
        { label: "40–45", low: 40, high: 45, count: 0 },
        { label: "45–50", low: 45, high: 50, count: 0 },
        { label: "≥50", low: 50, high: null, count: 0 }
      ],
      percentiles: { p10: 30.67, p25: 31.67, p50: 33.33, p75: 35.42, p90: 36.67 },
      sample_segments: 3
    },
    consistency: {
      coefficient_of_variation: 0.0925,
      stdev: 3.09,
      range: 7.5,
      volatility: "stable",
      stable_segments: 3
    },
    anomalies: [
      {
        end_date: "2026-11-02",
        km_per_liter: 37.5,
        deviation_pct: 12.5,
        z_score: 1.62,
        direction: "above",
        level: "info",
        brand: "Pertamax",
        distance_km: 300
      }
    ],
    comparison: {
      window: 1,
      recent_km_per_liter: 37.5,
      previous_km_per_liter: 30,
      delta_pct: 25,
      direction: "improving"
    },
    price_trend: {
      points: [
        { date: "2026-10-01", price: 10000 },
        { date: "2026-10-10", price: 10000 },
        { date: "2026-11-02", price: 11000 }
      ],
      first: 10000,
      last: 11000,
      min: 10000,
      max: 11000,
      change_pct: 10
    },
    weekday: [
      { weekday: 0, label: "Sen", segments: 1, distance_km: 300, km_per_liter: 33.333 },
      { weekday: 1, label: "Sel", segments: 0, distance_km: 0, km_per_liter: null },
      { weekday: 2, label: "Rab", segments: 0, distance_km: 0, km_per_liter: null },
      { weekday: 3, label: "Kam", segments: 0, distance_km: 0, km_per_liter: null },
      { weekday: 4, label: "Jum", segments: 0, distance_km: 0, km_per_liter: null },
      { weekday: 5, label: "Sab", segments: 1, distance_km: 300, km_per_liter: 37.5 },
      { weekday: 6, label: "Min", segments: 1, distance_km: 300, km_per_liter: 30 }
    ],
    score: {
      score: 72,
      grade: "B",
      components: { efficiency: 33, consistency: 63, trend: 100 }
    },
    projection: {
      tank_capacity_liters: 5,
      estimated_range_km: 166.7,
      avg_monthly_cost: 185000,
      avg_monthly_distance_km: 450,
      avg_monthly_liters: 18.5,
      estimated_yearly_cost: 2220000,
      estimated_yearly_liters: 222,
      days_per_tank: 10.5,
      cost_per_day: 6166.67
    },
    insights: [
      {
        level: "good",
        title: "Efisiensi membaik",
        detail: "Tren naik 12.5% dari segmen pertama ke terakhir."
      }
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

test("buildChartGeometry maps values inside the padded plot area", () => {
  const geometry = buildChartGeometry([30, 33, 37.5], { width: 200, height: 100 });

  assert.ok(geometry);
  assert.equal(geometry.points.length, 3);
  assert.equal(geometry.min, 30);
  assert.equal(geometry.max, 37.5);
  assert.equal(geometry.points[0].x, 34);
  assert.equal(geometry.points[2].x, 188);
  assert.ok(geometry.points[0].y > geometry.points[2].y, "higher km/L must sit higher");
  assert.match(geometry.linePath, /^M/);
  assert.match(geometry.areaPath, /Z$/);
  assert.equal(geometry.ticks.length, 3);
});

test("buildChartGeometry returns null without values", () => {
  assert.equal(buildChartGeometry([]), null);
  assert.equal(buildChartGeometry([Number.NaN]), null);
});

test("renderTrendChart draws gridlines, average line and last value", () => {
  const svg = renderTrendChart(segments, { average: 33.333 });

  assert.match(svg, /<svg/);
  assert.match(svg, /avg 33\.3/);
  assert.match(svg, /37\.5/);
  assert.match(svg, /stroke-dasharray/);
  assert.match(svg, /<circle/);
});

test("renderTrendChart falls back with fewer than two segments", () => {
  const svg = renderTrendChart([segments[0]]);
  assert.match(svg, /minimal dua segmen/);
  assert.doesNotMatch(svg, /<svg/);
});

test("renderFuelConsumptionBody renders the advanced analytics cards", () => {
  const html = renderFuelConsumptionBody(advancedReport());

  assert.match(html, /Skor Efisiensi/);
  assert.match(html, /72\/100/);
  assert.match(html, /Perbandingan Periode/);
  assert.match(html, /\+25,0%/);
  assert.match(html, /Konsistensi Konsumsi/);
  assert.match(html, /Stabil/);
  assert.match(html, /CV 9,3%/);
  assert.match(html, /Distribusi km\/L/);
  assert.match(html, /p50 33,3/);
  assert.match(html, /Tren Harga per Liter/);
  assert.match(html, /\+10,0%/);
  assert.match(html, /Profil per Hari/);
  assert.match(html, /Rincian Segmen/);
  assert.match(html, /Segmen Menyimpang/);
  assert.match(html, /z 1,62/);
  assert.match(html, /Hari per tangki/);
  assert.match(html, /10,5 hari/);
  assert.doesNotMatch(html, /<table/);
  assert.doesNotMatch(html, /NaN/);
  assert.doesNotMatch(html, /undefined/);
});

test("renderFuelConsumptionBody degrades without the advanced fields", () => {
  const html = renderFuelConsumptionBody(
    advancedReport({
      distribution: undefined,
      consistency: undefined,
      anomalies: undefined,
      comparison: undefined,
      price_trend: undefined,
      weekday: undefined,
      score: undefined,
      segments: []
    })
  );

  assert.match(html, /Butuh minimal dua periode segmen/);
  assert.match(html, /Belum ada distribusi km\/L/);
  assert.match(html, /Belum ada harga per liter/);
  assert.match(html, /Belum ada segmen per hari/);
  assert.match(html, /Tidak ada segmen yang menyimpang jauh/);
  assert.doesNotMatch(html, /NaN/);
  assert.doesNotMatch(html, /undefined/);
});
