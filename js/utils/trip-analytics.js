import { extractIsoDate } from "./date.js";

/**
 * Trip analytics: turns point A to point B records into fuel-consumption trend
 * data. Pure functions only, so the maths is testable without a browser.
 *
 * @module utils/trip-analytics
 */

/**
 * @typedef {Object} TripSummary
 * @property {number} count
 * @property {number} totalDistanceKm
 * @property {number} avgDistanceKm
 * @property {import("../types.js").Trip | null} longestTrip
 * @property {import("../types.js").Trip | null} shortestTrip
 * @property {Array<{ monthKey: string, count: number, distanceKm: number }>} byMonth
 * @property {Array<{ route: string, count: number, distanceKm: number }>} topRoutes
 */

/**
 * @typedef {Object} TripFuelEstimate
 * @property {number | null} liters
 * @property {number | null} cost
 * @property {number | null} costPerKm
 */

/**
 * @param {number} value
 * @param {number} decimals
 * @returns {number}
 */
function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * @param {import("../types.js").Trip} trip
 * @returns {string}
 */
export function tripRoute(trip) {
  const origin = String(trip?.origin || "").trim();
  const destination = String(trip?.destination || "").trim();
  if (!origin && !destination) return "—";
  return `${origin || "—"} → ${destination || "—"}`;
}

/**
 * Derives a trip's distance from its odometer readings, so the distance field
 * can be filled automatically and can never disagree with the odometers.
 *
 * @param {unknown} start
 * @param {unknown} end
 * @returns {{ distanceKm: number | null, error: string | null }}
 */
export function deriveTripDistance(start, end) {
  const startKm = toOdometer(start);
  const endKm = toOdometer(end);
  if (startKm === null || endKm === null) return { distanceKm: null, error: null };
  if (endKm < startKm) {
    return {
      distanceKm: null,
      error: "Odometer akhir tidak boleh lebih kecil dari odometer awal."
    };
  }
  if (endKm === startKm) {
    return {
      distanceKm: null,
      error: "Odometer akhir harus lebih besar dari odometer awal."
    };
  }
  return { distanceKm: round(endKm - startKm, 1), error: null };
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function toOdometer(value) {
  if (value === null || value === undefined) return null;
  let raw = String(value).trim();
  if (!raw) return null;
  // Accept Indonesian formatting such as "1.200,4" as well as plain "1200.4".
  if (raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".");
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * @param {import("../types.js").Trip[]} [trips]
 * @returns {TripSummary}
 */
export function summarizeTrips(trips = []) {
  const rows = Array.isArray(trips) ? trips.filter(Boolean) : [];
  const distances = rows.map((trip) => Number(trip.distance_km) || 0).filter((km) => km > 0);
  const totalDistanceKm = distances.reduce((acc, km) => acc + km, 0);

  /** @type {Map<string, { count: number, distanceKm: number }>} */
  const months = new Map();
  /** @type {Map<string, { count: number, distanceKm: number }>} */
  const routes = new Map();

  for (const trip of rows) {
    const km = Number(trip.distance_km) || 0;
    const monthKey = (extractIsoDate(trip.started_at) || "").slice(0, 7);

    const month = months.get(monthKey) || { count: 0, distanceKm: 0 };
    month.count += 1;
    month.distanceKm += km;
    months.set(monthKey, month);

    const route = tripRoute(trip);
    const entry = routes.get(route) || { count: 0, distanceKm: 0 };
    entry.count += 1;
    entry.distanceKm += km;
    routes.set(route, entry);
  }

  const byMonth = [...months.entries()]
    .map(([monthKey, value]) => ({
      monthKey,
      count: value.count,
      distanceKm: round(value.distanceKm, 1)
    }))
    .sort((a, b) => (a.monthKey < b.monthKey ? 1 : -1));

  const topRoutes = [...routes.entries()]
    .map(([route, value]) => ({
      route,
      count: value.count,
      distanceKm: round(value.distanceKm, 1)
    }))
    .sort((a, b) => b.count - a.count || b.distanceKm - a.distanceKm)
    .slice(0, 5);

  const sorted = rows
    .filter((trip) => (Number(trip.distance_km) || 0) > 0)
    .sort((a, b) => (Number(a.distance_km) || 0) - (Number(b.distance_km) || 0));

  return {
    count: rows.length,
    totalDistanceKm: round(totalDistanceKm, 1),
    avgDistanceKm: distances.length ? round(totalDistanceKm / distances.length, 1) : 0,
    longestTrip: sorted.length ? sorted[sorted.length - 1] : null,
    shortestTrip: sorted.length ? sorted[0] : null,
    byMonth,
    topRoutes
  };
}

/**
 * Estimates the fuel a single trip consumed, using the vehicle's measured
 * efficiency and the average price per litre.
 *
 * @param {import("../types.js").Trip} trip
 * @param {{ kmPerLiter?: number | null, pricePerLiter?: number | null }} [options]
 * @returns {TripFuelEstimate}
 */
export function estimateTripFuel(trip, { kmPerLiter = null, pricePerLiter = null } = {}) {
  const distance = Number(trip?.distance_km) || 0;
  const efficiency = Number(kmPerLiter);
  const price = Number(pricePerLiter);

  if (!(distance > 0) || !(efficiency > 0)) {
    return { liters: null, cost: null, costPerKm: null };
  }

  const liters = distance / efficiency;
  const cost = price > 0 ? liters * price : null;

  return {
    liters: round(liters, 3),
    cost: cost === null ? null : round(cost, 2),
    costPerKm: cost === null ? null : round(cost / distance, 2)
  };
}

/**
 * Builds the per-trip and per-month series used by the trend chart.
 *
 * @param {import("../types.js").Trip[]} [trips]
 * @param {{ kmPerLiter?: number | null, pricePerLiter?: number | null }} [options]
 * @returns {{
 *   series: Array<{ id: string, date: string, route: string, distanceKm: number, liters: number | null, cost: number | null, costPerKm: number | null }>,
 *   monthly: Array<{ monthKey: string, count: number, distanceKm: number, liters: number | null, cost: number | null, costPerKm: number | null }>,
 *   avgCostPerKm: number | null
 * }}
 */
export function buildTripTrend(trips = [], { kmPerLiter = null, pricePerLiter = null } = {}) {
  const rows = (Array.isArray(trips) ? trips : []).filter(Boolean);

  const series = rows
    .map((trip) => {
      const estimate = estimateTripFuel(trip, { kmPerLiter, pricePerLiter });
      return {
        id: String(trip.id || ""),
        date: extractIsoDate(trip.started_at) || "",
        route: tripRoute(trip),
        distanceKm: round(Number(trip.distance_km) || 0, 1),
        liters: estimate.liters,
        cost: estimate.cost,
        costPerKm: estimate.costPerKm
      };
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  /** @type {Map<string, { count: number, distanceKm: number, liters: number, cost: number, hasCost: boolean }>} */
  const months = new Map();

  for (const point of series) {
    const monthKey = point.date.slice(0, 7);
    const bucket = months.get(monthKey) || {
      count: 0,
      distanceKm: 0,
      liters: 0,
      cost: 0,
      hasCost: false
    };
    bucket.count += 1;
    bucket.distanceKm += point.distanceKm;
    if (point.liters !== null) bucket.liters += point.liters;
    if (point.cost !== null) {
      bucket.cost += point.cost;
      bucket.hasCost = true;
    }
    months.set(monthKey, bucket);
  }

  const monthly = [...months.entries()]
    .map(([monthKey, bucket]) => ({
      monthKey,
      count: bucket.count,
      distanceKm: round(bucket.distanceKm, 1),
      liters: bucket.liters > 0 ? round(bucket.liters, 3) : null,
      cost: bucket.hasCost ? round(bucket.cost, 2) : null,
      costPerKm:
        bucket.hasCost && bucket.distanceKm > 0 ? round(bucket.cost / bucket.distanceKm, 2) : null
    }))
    .sort((a, b) => (a.monthKey < b.monthKey ? 1 : -1));

  const totalDistance = series.reduce((acc, point) => acc + point.distanceKm, 0);
  const totalCost = series.reduce((acc, point) => acc + (point.cost || 0), 0);
  const hasAnyCost = series.some((point) => point.cost !== null);

  return {
    series,
    monthly,
    avgCostPerKm:
      hasAnyCost && totalDistance > 0 ? round(totalCost / totalDistance, 2) : null
  };
}

/**
 * Sums real fuel spend per month so the cost-per-km trend reflects what was
 * actually paid at the pump instead of a single global price.
 *
 * @param {import("../types.js").FuelLog[]} [fuelLogs]
 * @returns {Map<string, number>}
 */
function monthlyFuelSpend(fuelLogs = []) {
  /** @type {Map<string, number>} */
  const spend = new Map();
  for (const log of Array.isArray(fuelLogs) ? fuelLogs : []) {
    if (!log) continue;
    const monthKey = (extractIsoDate(log.logged_at) || "").slice(0, 7);
    if (!monthKey) continue;
    const cost = Number(log.total_cost) || 0;
    if (!(cost > 0)) continue;
    spend.set(monthKey, (spend.get(monthKey) || 0) + cost);
  }
  return spend;
}

/**
 * Compares the latest month of trips against the month before it.
 *
 * When `fuelLogs` are supplied the cost per km uses the real monthly fuel
 * spend divided by the distance driven that month, so the direction can
 * actually move. Otherwise it falls back to the estimated price per litre.
 *
 * @param {import("../types.js").Trip[]} [trips]
 * @param {{ kmPerLiter?: number | null, pricePerLiter?: number | null, fuelLogs?: import("../types.js").FuelLog[] }} [options]
 * @returns {{ currentMonth: string, previousMonth: string, currentCostPerKm: number | null, previousCostPerKm: number | null, deltaPct: number | null, direction: "improving" | "declining" | "stable" | "insufficient-data" }}
 */
export function compareTripMonths(
  trips = [],
  { kmPerLiter = null, pricePerLiter = null, fuelLogs = [] } = {}
) {
  const { monthly } = buildTripTrend(trips, { kmPerLiter, pricePerLiter });
  const spend = monthlyFuelSpend(fuelLogs);

  const withCost = monthly
    .map((row) => {
      const monthSpend = spend.get(row.monthKey) || 0;
      if (monthSpend > 0 && row.distanceKm > 0) {
        return { ...row, costPerKm: round(monthSpend / row.distanceKm, 2) };
      }
      return row;
    })
    .filter((row) => row.costPerKm !== null);

  if (withCost.length < 2) {
    return {
      currentMonth: withCost[0]?.monthKey || "",
      previousMonth: "",
      currentCostPerKm: withCost[0]?.costPerKm ?? null,
      previousCostPerKm: null,
      deltaPct: null,
      direction: "insufficient-data"
    };
  }

  const [current, previous] = withCost;
  const deltaPct =
    previous.costPerKm > 0
      ? ((current.costPerKm - previous.costPerKm) / previous.costPerKm) * 100
      : null;

  /** @type {"improving" | "declining" | "stable" | "insufficient-data"} */
  let direction = "stable";
  if (deltaPct !== null) {
    if (deltaPct <= -3) direction = "improving";
    else if (deltaPct >= 3) direction = "declining";
  }

  return {
    currentMonth: current.monthKey,
    previousMonth: previous.monthKey,
    currentCostPerKm: current.costPerKm,
    previousCostPerKm: previous.costPerKm,
    deltaPct: deltaPct === null ? null : round(deltaPct, 2),
    direction
  };
}
