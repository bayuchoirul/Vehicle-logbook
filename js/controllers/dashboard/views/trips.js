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

/** @type {"summary" | "history"} */
let activeTripTab = "summary";

/**
 * Renders the full trip history: every recorded journey, newest first, with the
 * odometer readings and notes captured by the add-trip dialog.
 *
 * @param {import("../../../types.js").Trip[]} trips
 * @returns {string}
 */
export function renderTripHistoryList(trips) {
  if (!trips.length) {
    return `
      <div class="py-6 text-center">
        <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Belum ada perjalanan tercatat.</p>
        <p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Tekan &ldquo;+ Perjalanan&rdquo; untuk mencatat rute pertama Anda.
        </p>
      </div>
    `;
  }

  const ordered = [...trips].sort((a, b) => {
    const byDate = String(b.started_at || "").localeCompare(String(a.started_at || ""));
    if (byDate !== 0) return byDate;
    return String(b.created_at || "").localeCompare(String(a.created_at || ""));
  });

  return ordered
    .map((trip) => {
      const odoStart = Number(trip.odometer_start);
      const odoEnd = Number(trip.odometer_end);
      const hasOdometer =
        Number.isFinite(odoStart) && Number.isFinite(odoEnd) && odoEnd > 0;
      const odometerLabel = hasOdometer
        ? `${formatNumber(odoStart, 0)} → ${formatNumber(odoEnd, 0)} km`
        : "";
      const notes = String(trip.notes || "").trim();

      return `
        <div class="flex items-start justify-between gap-2 py-2.5">
          <div class="min-w-0">
            <p class="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(
              tripRoute(trip)
            )}</p>
            <p class="mt-0.5 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              ${escapeHtml(formatDateID(trip.started_at))} • ${escapeHtml(
                `${formatNumber(Number(trip.distance_km) || 0, 1)} km`
              )}${odometerLabel ? ` • ${escapeHtml(odometerLabel)}` : ""}
            </p>
            ${
              notes
                ? `<p class="mt-0.5 truncate text-[10px] italic text-slate-400 dark:text-slate-500">${escapeHtml(
                    notes
                  )}</p>`
                : ""
            }
          </div>
          <button
            type="button"
            data-trip-delete="${escapeHtml(String(trip.id || ""))}"
            aria-label="Hapus perjalanan"
            class="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
          >
            Hapus
          </button>
        </div>
      `;
    })
    .join("");
}

/**
 * Applies the active tab to the DOM without re-rendering the lists.
 *
 * @param {"summary" | "history"} tab
 */
function applyTripTab(tab) {
  activeTripTab = tab === "history" ? "history" : "summary";

  for (const button of document.querySelectorAll("[data-trip-tab]")) {
    const isActive = button.getAttribute("data-trip-tab") === activeTripTab;
    button.setAttribute("aria-selected", isActive ? "true" : "false");
  }

  qs("#trip-panel-summary")?.classList.toggle("hidden", activeTripTab !== "summary");
  qs("#trip-panel-history")?.classList.toggle("hidden", activeTripTab !== "history");
}

/**
 * Wires the Ringkasan / Riwayat tabs once. Safe to call repeatedly.
 *
 * @returns {void}
 */
export function bindTripTabs() {
  const tablist = qs("#trip-tab-summary")?.parentElement;
  if (!tablist || tablist.dataset.bound === "true") return;
  tablist.dataset.bound = "true";

  tablist.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    const button = target?.closest?.("[data-trip-tab]");
    if (!button) return;
    applyTripTab(/** @type {"summary" | "history"} */ (button.getAttribute("data-trip-tab")));
  });

  applyTripTab(activeTripTab);
}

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
  const historyEl = qs("#trip-history");
  const countEl = qs("#trip-history-count");
  if (!summaryEl && !trendEl && !listEl && !historyEl) return;

  bindTripTabs();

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
  if (historyEl) historyEl.innerHTML = renderTripHistoryList(trips);
  if (countEl) countEl.textContent = String(trips.length);
}
