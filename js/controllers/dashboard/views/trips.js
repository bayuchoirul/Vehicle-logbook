import { formatDateID, formatMonthYearID } from "../../../utils/date.js";
import { escapeHtml, qs } from "../../../utils/dom.js";
import { formatIDR, formatNumber } from "../../../utils/metrics.js";
import { statTile } from "../../../utils/ui-tokens.js";
import {
  buildTripTrend,
  compareTripMonths,
  summarizeTrips,
  tripRoute
} from "../../../utils/trip-analytics.js";

/**
 * Trip card: summary tiles, monthly cost-per-km trend and the latest routes.
 *
 * @module controllers/dashboard/views/trips
 */

const MAX_TRIPS_SHOWN = 5;

/**
 * @param {import("../../../types.js").FuelLog[]} [fuelLogs]
 * @returns {number | null}
 */
function averagePricePerLiter(fuelLogs = []) {
  const prices = (fuelLogs || [])
    .map((log) => Number(log.price_per_liter) || 0)
    .filter((price) => price > 0);
  if (!prices.length) return null;
  return prices.reduce((acc, price) => acc + price, 0) / prices.length;
}

/**
 * @param {Array<{ monthKey: string, distanceKm: number, costPerKm: number | null }>} monthly
 * @returns {string}
 */
function renderTripTrend(monthly) {
  if (!monthly.length) {
    return `<p class="text-xs text-slate-500 dark:text-slate-400">Belum ada tren bulanan. Tambahkan perjalanan untuk melihatnya.</p>`;
  }

  const rows = monthly.slice(0, 4);
  const maxDistance = Math.max(...rows.map((row) => row.distanceKm), 1);

  return rows
    .map((row) => {
      const pct = Math.max(4, Math.round((row.distanceKm / maxDistance) * 100));
      const costLabel =
        row.costPerKm === null ? "—" : `${formatIDR(row.costPerKm)}/km`;
      return `
        <div class="flex items-center gap-2">
          <span class="w-16 shrink-0 text-[10px] font-semibold text-slate-500 dark:text-slate-400">${escapeHtml(
            formatMonthYearID(row.monthKey)
          )}</span>
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div class="h-full rounded-full bg-indigo-500" style="width: ${pct}%"></div>
          </div>
          <span class="w-14 shrink-0 text-right text-[10px] font-semibold text-slate-700 tabular-nums dark:text-slate-300">${escapeHtml(
            `${formatNumber(row.distanceKm, 0)} km`
          )}</span>
          <span class="w-20 shrink-0 text-right text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">${escapeHtml(
            costLabel
          )}</span>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {import("../../../types.js").Trip[]} trips
 * @param {{ kmPerLiter: number | null, pricePerLiter: number | null }} estimate
 * @returns {string}
 */
function renderTripList(trips, estimate) {
  if (!trips.length) {
    return `<p class="py-4 text-center text-xs text-slate-500 dark:text-slate-400">Belum ada perjalanan tercatat.</p>`;
  }

  const { series } = buildTripTrend(trips, estimate);
  const recent = [...series].reverse().slice(0, MAX_TRIPS_SHOWN);

  return recent
    .map((point) => {
      const cost = point.cost === null ? "—" : formatIDR(point.cost);
      return `
        <div class="flex items-start justify-between gap-2 py-2.5">
          <div class="min-w-0">
            <p class="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(
              point.route
            )}</p>
            <p class="mt-0.5 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              ${escapeHtml(formatDateID(point.date))} • ${escapeHtml(
                `${formatNumber(point.distanceKm, 1)} km`
              )}${point.liters === null ? "" : ` • ${escapeHtml(`${formatNumber(point.liters, 2)} L`)}`}
            </p>
          </div>
          <p class="shrink-0 text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">${escapeHtml(
            cost
          )}</p>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {{
 *   trips?: import("../../../types.js").Trip[],
 *   fuelLogs?: import("../../../types.js").FuelLog[],
 *   telemetry?: { avgKmPerLiter?: number | null }
 * }} params
 * @returns {void}
 */
export function renderTrips({ trips = [], fuelLogs = [], telemetry = {} } = {}) {
  const summaryEl = qs("#trip-summary");
  const trendEl = qs("#trip-trend");
  const listEl = qs("#trip-list");
  if (!summaryEl && !trendEl && !listEl) return;

  const summary = summarizeTrips(trips);
  const estimate = {
    kmPerLiter: Number(telemetry?.avgKmPerLiter) > 0 ? Number(telemetry.avgKmPerLiter) : null,
    pricePerLiter: averagePricePerLiter(fuelLogs)
  };
  const trend = buildTripTrend(trips, estimate);
  const comparison = compareTripMonths(trips, { ...estimate, fuelLogs });

  if (summaryEl) {
    summaryEl.innerHTML = [
      statTile({ label: "Perjalanan", value: `${summary.count}x` }),
      statTile({
        label: "Total Jarak",
        value: `${formatNumber(summary.totalDistanceKm, 0)} km`
      }),
      statTile({
        label: "Rata-rata",
        value: `${formatNumber(summary.avgDistanceKm, 1)} km`,
        hint: summary.longestTrip
          ? `Terjauh ${formatNumber(summary.longestTrip.distance_km, 0)} km`
          : ""
      }),
      statTile({
        label: "Biaya / km",
        value: trend.avgCostPerKm === null ? "—" : formatIDR(trend.avgCostPerKm),
        hint:
          comparison.direction === "improving"
            ? "Membaik dari bulan lalu"
            : comparison.direction === "declining"
              ? "Memburuk dari bulan lalu"
              : ""
      })
    ].join("");
  }

  if (trendEl) trendEl.innerHTML = renderTripTrend(trend.monthly);
  if (listEl) listEl.innerHTML = renderTripList(trips, estimate);
}
