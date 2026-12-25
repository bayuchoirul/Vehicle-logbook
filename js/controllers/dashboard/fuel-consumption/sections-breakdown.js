import { escapeHtml } from "../../../utils/dom.js";
import { formatIDR, formatLiters, formatNumber } from "../../../utils/metrics.js";
import { VOLATILITY_LABEL, VOLATILITY_TONE, miniStat, num } from "./formatters.js";

/**
 * Breakdown sections for the fuel consumption report: monthly spend, fuel
 * brands, consumption consistency, km/L distribution, and weekday profile.
 *
 * @module controllers/dashboard/fuel-consumption/sections-breakdown
 */

/**
 * @param {any[]} monthly
 * @returns {string}
 */
export function renderMonthlyBars(monthly) {
  if (!monthly.length) {
    return `<p class="text-xs text-slate-500">Belum ada data bulanan.</p>`;
  }

  const maxCost = Math.max(...monthly.map((row) => Number(row.cost) || 0), 1);

  return monthly
    .slice(-6)
    .map((row) => {
      const pct = Math.max(3, Math.round(((Number(row.cost) || 0) / maxCost) * 100));
      const delta = Number(row.delta_pct);
      const deltaHtml = Number.isFinite(delta)
        ? `<span class="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold tabular-nums ${
            delta >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
          }">${delta >= 0 ? "+" : ""}${formatNumber(delta, 1)}%</span>`
        : "";
      return `
        <div class="flex items-center gap-2">
          <span class="w-14 shrink-0 text-[10px] font-semibold text-slate-500">${escapeHtml(row.label)}</span>
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/80">
            <div class="h-full rounded-full bg-sky-500" style="width: ${pct}%"></div>
          </div>
          ${deltaHtml}
          <span class="w-20 shrink-0 text-right text-[10px] font-semibold text-slate-700 tabular-nums">${escapeHtml(
            formatIDR(row.cost)
          )}</span>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {any[]} brands
 * @param {number | null | undefined} overall
 * @returns {string}
 */
export function renderBrands(brands, overall) {
  if (!brands.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen per merek BBM.</p>`;
  }

  const baseline = Number(overall);

  return brands
    .map((row) => {
      const value = Number(row.km_per_liter);
      const delta =
        Number.isFinite(baseline) && baseline > 0 && Number.isFinite(value)
          ? ((value - baseline) / baseline) * 100
          : null;
      const deltaHtml =
        delta === null
          ? ""
          : `<span class="rounded-full px-1.5 py-0.5 text-[9px] font-bold tabular-nums ${
              delta >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
            }">${delta >= 0 ? "+" : ""}${formatNumber(delta, 1)}%</span>`;

      return `
      <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
        <div class="min-w-0">
          <p class="truncate text-xs font-semibold text-slate-800">${escapeHtml(row.brand)}</p>
          <p class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(
            formatLiters(row.liters)
          )} • ${row.segments} segmen</p>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          ${deltaHtml}
          <span class="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 tabular-nums">
            ${row.km_per_liter === null ? "—" : `${formatNumber(row.km_per_liter, 2)} km/L`}
          </span>
        </div>
      </div>
    `;
    })
    .join("");
}

/**
 * @param {any} consistency
 * @returns {string}
 */
export function renderConsistency(consistency) {
  const cv = Number(consistency?.coefficient_of_variation);
  const volatility = consistency?.volatility || "unknown";
  const tone = VOLATILITY_TONE[volatility] || VOLATILITY_TONE.unknown;

  return `
    <div class="mt-2 flex items-center justify-between gap-2">
      <span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${tone}">${escapeHtml(
        VOLATILITY_LABEL[volatility] || VOLATILITY_LABEL.unknown
      )}</span>
      <span class="text-[10px] font-semibold text-slate-500 tabular-nums">${
        Number.isFinite(cv) ? `CV ${formatNumber(cv * 100, 1)}%` : "CV —"
      }</span>
    </div>
    <div class="mt-2 grid grid-cols-2 gap-2">
      ${miniStat("Simpangan baku", num(consistency?.stdev, 2, " km/L"))}
      ${miniStat("Rentang", num(consistency?.range, 2, " km/L"))}
    </div>
  `;
}

/**
 * @param {any} distribution
 * @returns {string}
 */
export function renderDistribution(distribution) {
  const buckets = Array.isArray(distribution?.buckets) ? distribution.buckets : [];
  if (!buckets.length) {
    return `<p class="text-xs text-slate-500">Belum ada distribusi km/L.</p>`;
  }

  const maxCount = Math.max(...buckets.map((bucket) => Number(bucket.count) || 0), 1);
  const percentiles = distribution?.percentiles || {};

  const bars = buckets
    .map((bucket) => {
      const count = Number(bucket.count) || 0;
      const pct = Math.round((count / maxCount) * 100);
      return `
        <div class="flex items-center gap-2">
          <span class="w-12 shrink-0 text-[10px] font-semibold text-slate-500 tabular-nums">${escapeHtml(
            String(bucket.label)
          )}</span>
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/80">
            <div class="h-full rounded-full ${count ? "bg-indigo-500" : "bg-slate-300"}" style="width: ${Math.max(
              count ? 4 : 0,
              pct
            )}%"></div>
          </div>
          <span class="w-6 shrink-0 text-right text-[10px] font-bold text-slate-700 tabular-nums">${count}</span>
        </div>
      `;
    })
    .join("");

  return `
    <div class="mt-2 space-y-1.5">${bars}</div>
    <div class="mt-2 flex flex-wrap gap-1.5 text-[10px] font-semibold text-slate-600">
      <span class="rounded-full bg-slate-100 px-2 py-0.5 tabular-nums">p10 ${num(percentiles.p10, 1)}</span>
      <span class="rounded-full bg-slate-100 px-2 py-0.5 tabular-nums">p50 ${num(percentiles.p50, 1)}</span>
      <span class="rounded-full bg-slate-100 px-2 py-0.5 tabular-nums">p90 ${num(percentiles.p90, 1)}</span>
    </div>
  `;
}

/**
 * @param {any[]} weekday
 * @returns {string}
 */
export function renderWeekday(weekday) {
  const rows = Array.isArray(weekday) ? weekday : [];
  const withData = rows.filter((row) => Number(row.km_per_liter) > 0);
  if (!withData.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen per hari.</p>`;
  }

  const max = Math.max(...withData.map((row) => Number(row.km_per_liter) || 0), 1);

  const bars = rows
    .map((row) => {
      const value = Number(row.km_per_liter);
      const hasValue = Number.isFinite(value) && value > 0;
      const height = hasValue ? Math.max(6, Math.round((value / max) * 100)) : 0;
      return `
        <div class="flex flex-1 flex-col items-center gap-1">
          <div class="flex h-16 w-full items-end">
            <div class="w-full rounded-t ${hasValue ? "bg-indigo-500/80" : "bg-slate-200"}" style="height: ${height}%"></div>
          </div>
          <span class="text-[9px] font-bold text-slate-500">${escapeHtml(String(row.label))}</span>
          <span class="text-[9px] font-semibold text-slate-400 tabular-nums">${
            hasValue ? formatNumber(value, 1) : "—"
          }</span>
        </div>
      `;
    })
    .join("");

  return `<div class="mt-2 flex items-end gap-1">${bars}</div>`;
}
