import { formatDateID } from "../../../utils/date.js";
import { escapeHtml, qs } from "../../../utils/dom.js";
import {
  formatIDR,
  formatLiters,
  formatNumber,
  summarizeFuelBrandBreakdown
} from "../../../utils/metrics.js";

/**
 * Spend chart, efficiency trend and fuel brand mix.
 *
 * @module controllers/dashboard/views/charts
 */

/**
 * @param {import("../../../types.js").MonthlySpendBucket[]} buckets
 */
export function renderMonthlyChart(buckets) {
  const container = qs("#monthly-spend-chart");
  if (!container) return;

  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);

  container.innerHTML = buckets
    .map((b) => {
      const fuelPct = Math.round((b.fuel / maxTotal) * 100);
      const maintPct = Math.round((b.maintenance / maxTotal) * 100);
      return `
        <div class="min-w-0 space-y-1">
          <div class="flex flex-col gap-0.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-2">
            <span class="shrink-0 font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(b.label)}</span>
            <span class="font-semibold text-slate-800 dark:text-slate-100 tabular-nums break-words">
              <span class="text-sky-700">BBM ${escapeHtml(formatIDR(b.fuel))}</span> •
              <span class="text-amber-700">Servis ${escapeHtml(formatIDR(b.maintenance))}</span>
            </span>
          </div>
          <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div class="bg-sky-500 transition-all" style="width: ${fuelPct}%" title="BBM: ${escapeHtml(
              formatIDR(b.fuel)
            )}"></div>
            <div class="bg-amber-500 transition-all" style="width: ${maintPct}%" title="Servis: ${escapeHtml(
              formatIDR(b.maintenance)
            )}"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {import("../../../types.js").Vehicle | null} vehicle
 * @param {import("../../../types.js").VehicleTelemetrySummary} telemetry
 */
export function renderEfficiencyTrend(vehicle, telemetry) {
  const container = qs("#efficiency-trend-chart");
  const rangeBadge = qs("#kpi-tank-range");
  const tankCap = Number(vehicle?.tank_capacity_liters ?? 3.7);

  if (rangeBadge) {
    if (telemetry.avgKmPerLiter !== null && tankCap > 0) {
      const estRange = Math.round(telemetry.avgKmPerLiter * tankCap);
      rangeBadge.textContent = `1 Tangki (${formatLiters(tankCap)}): ~${formatNumber(estRange, 0)} km`;
    } else {
      rangeBadge.textContent = "Estimasi tangki: — km";
    }
  }

  if (!container) return;

  const recentPoints = telemetry.efficiencySeries.slice(-8);
  if (!recentPoints.length) {
    container.innerHTML = `<p class="text-sm text-slate-500 dark:text-slate-400">Catat minimal 2 kali pengisian <strong>Full Tank</strong> untuk melihat grafik tren km/L.</p>`;
    return;
  }

  const maxKmpl = Math.max(...recentPoints.map((p) => p.km_per_liter), 1);
  const bestKmpl = Math.max(...recentPoints.map((p) => p.km_per_liter));

  container.innerHTML = recentPoints
    .map((pt) => {
      const pct = Math.max(8, Math.round((pt.km_per_liter / maxKmpl) * 100));
      const isBest = pt.km_per_liter === bestKmpl && recentPoints.length > 1;
      const barColor = isBest ? "bg-emerald-500" : "bg-sky-500";
      return `
        <div class="min-w-0 space-y-1">
          <div class="flex items-baseline justify-between gap-2">
            <span class="min-w-0 truncate text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              ${escapeHtml(formatDateID(pt.logged_at))} · ${formatNumber(pt.distance_km, 0)} km ·
              ${formatLiters(pt.liters_used)}
            </span>
            <span class="shrink-0 text-xs font-bold tabular-nums ${
              isBest ? "text-emerald-700" : "text-slate-900 dark:text-slate-100"
            }">
              ${formatNumber(pt.km_per_liter, 2)}
              <span class="text-[10px] font-semibold text-slate-400 dark:text-slate-500">km/L</span>
            </span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div class="${barColor} h-full rounded-full transition-all" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {import("../../../types.js").FuelLog[]} fuelLogs
 */
export function renderFuelBrandBreakdown(fuelLogs) {
  const container = qs("#fuel-brand-breakdown");
  if (!container) return;

  const rows = summarizeFuelBrandBreakdown(fuelLogs);
  const totalEl = qs("#fuel-brand-total");

  if (!rows.length) {
    if (totalEl) totalEl.textContent = "Belum ada data";
    container.innerHTML = `<p class="text-sm text-slate-500 dark:text-slate-400">Belum ada data pengisian BBM.</p>`;
    return;
  }

  const totalCost = rows.reduce((acc, row) => acc + row.totalCost, 0);
  const totalLiters = rows.reduce((acc, row) => acc + row.totalLiters, 0);

  if (totalEl) {
    totalEl.textContent = `${rows.length} produk • ${formatLiters(totalLiters)}`;
  }

  container.innerHTML = rows
    .map((row) => {
      const costPct = totalCost > 0 ? Math.round((row.totalCost / totalCost) * 100) : 0;
      const literPct = totalLiters > 0 ? Math.round((row.totalLiters / totalLiters) * 100) : 0;
      return `
      <div class="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5">
        <div class="flex items-baseline justify-between gap-2">
          <p class="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(row.brand)}</p>
          <p class="shrink-0 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">${escapeHtml(
            formatIDR(row.totalCost)
          )}</p>
        </div>
        <div class="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div class="h-full rounded-full bg-sky-500 transition-all" style="width: ${costPct}%"></div>
        </div>
        <div class="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          <span>${costPct}% biaya • ${literPct}% volume</span>
          <span>${row.fillCount}x isi • ${formatLiters(row.totalLiters)} • ${escapeHtml(
            formatIDR(row.avgPricePerLiter)
          )}/L</span>
        </div>
      </div>
    `;
    })
    .join("");
}
