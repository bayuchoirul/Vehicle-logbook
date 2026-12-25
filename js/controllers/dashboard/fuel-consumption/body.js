import { escapeHtml } from "../../../utils/dom.js";
import { formatIDR, formatLiters, formatNumber } from "../../../utils/metrics.js";
import { statTile } from "../../../utils/ui-tokens.js";
import { renderTrendChart } from "./chart.js";
import { CONFIDENCE_LABEL, card } from "./formatters.js";
import {
  renderBrands,
  renderConsistency,
  renderDistribution,
  renderMonthlyBars,
  renderWeekday
} from "./sections-breakdown.js";
import { renderAnomalies, renderPriceTrend, renderSegmentTable } from "./sections-detail.js";
import {
  renderComparison,
  renderInsights,
  renderProjection,
  renderScoreGauge,
  renderSegmentSummary
} from "./sections-overview.js";

/**
 * Markup orchestrator for the Python fuel analysis report.
 *
 * @module controllers/dashboard/fuel-consumption/body
 */

/**
 * Renders the whole analysis body.
 *
 * @param {any} report
 * @returns {string}
 */
export function renderFuelConsumptionBody(report) {
  const efficiency = report.efficiency || {};
  const cost = report.cost || {};
  const summary = report.summary || {};
  const trend = report.trend || {};
  const projection = report.projection || {};

  const kmPerLiter = efficiency.km_per_liter;
  const hasData = efficiency.sample_segments > 0;

  const trendLabel =
    trend.direction === "improving"
      ? "Membaik"
      : trend.direction === "declining"
        ? "Menurun"
        : trend.direction === "stable"
          ? "Stabil"
          : "Data kurang";

  const trendClass =
    trend.direction === "improving"
      ? "text-emerald-700"
      : trend.direction === "declining"
        ? "text-rose-700"
        : "text-slate-600";

  return `
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl bg-gradient-to-br from-sky-600 to-indigo-700 p-4 text-white lg:col-span-1">
        <p class="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-100/80">Efisiensi Rata-Rata</p>
        <p class="mt-1 text-3xl font-bold tabular-nums break-words">
          ${hasData ? escapeHtml(formatNumber(kmPerLiter, 2)) : "—"}
          <span class="text-sm font-semibold text-sky-100/90">km/L</span>
        </p>
        <p class="mt-1 text-[11px] text-sky-100/80 tabular-nums">
          ${hasData ? `${escapeHtml(formatNumber(efficiency.liters_per_100km, 2))} L/100 km` : "Butuh dua full tank"}
        </p>
        <div class="mt-3 flex flex-wrap gap-1.5 text-[10px] font-semibold">
          <span class="rounded-full bg-white/15 px-2 py-0.5 ring-1 ring-white/20">${escapeHtml(
            CONFIDENCE_LABEL[efficiency.confidence] || "—"
          )}</span>
          <span class="rounded-full bg-white/15 px-2 py-0.5 ring-1 ring-white/20">${escapeHtml(
            `${efficiency.sample_segments || 0} segmen`
          )}</span>
        </div>
        <div class="mt-3 border-t border-white/20 pt-2 text-[11px]">
          <p class="text-sky-100/80">Tren efisiensi</p>
          <p class="font-bold">${escapeHtml(trendLabel)}${
            trend.change_pct !== null && trend.change_pct !== undefined
              ? ` (${trend.change_pct > 0 ? "+" : ""}${escapeHtml(formatNumber(trend.change_pct, 1))}%)`
              : ""
          }</p>
        </div>
        ${renderScoreGauge(report.score || {})}
      </div>

      <div class="lg:col-span-2">
        <div class="rounded-xl border border-slate-200 bg-white p-3">
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-semibold text-slate-600">Tren km/L per Segmen</p>
            <span class="text-[10px] font-semibold ${trendClass}">${escapeHtml(trendLabel)}</span>
          </div>
          <div class="mt-1">${renderTrendChart(report.segments || [], {
            average: efficiency.km_per_liter
          })}</div>
        </div>

        <div class="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          ${statTile({ label: "Rp / km", value: cost.cost_per_km === null ? "—" : formatIDR(cost.cost_per_km) })}
          ${statTile({ label: "Rp / 100 km", value: cost.cost_per_100km === null ? "—" : formatIDR(cost.cost_per_100km) })}
          ${statTile({ label: "Total Liter", value: formatLiters(summary.total_liters) })}
          ${statTile({
            label: "Total Isi",
            value: `${summary.fills || 0}x`,
            hint: `${summary.full_tank_fills || 0} full tank`
          })}
        </div>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      ${card("Perbandingan Periode", renderComparison(report.comparison || {}))}
      ${card("Konsistensi Konsumsi", renderConsistency(report.consistency || {}))}
      ${card("Distribusi km/L", renderDistribution(report.distribution || {}))}
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      ${card("Pengeluaran Bulanan", `<div class="mt-2 space-y-1.5">${renderMonthlyBars(report.monthly || [])}</div>`)}
      ${card(
        "Efisiensi per Merek BBM",
        `<div class="mt-2 space-y-1.5">${renderBrands(report.brands || [], kmPerLiter)}</div>`
      )}
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      ${card("Tren Harga per Liter", renderPriceTrend(report.price_trend || {}))}
      ${card("Profil per Hari", renderWeekday(report.weekday || []))}
      ${card("Temuan Otomatis", `<ul class="mt-2 space-y-2">${renderInsights(report.insights || [])}</ul>`)}
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      ${card(
        "Ringkasan Segmen Full-to-Full",
        `<div class="mt-2">${renderSegmentSummary(report.segments || [])}</div>`,
        {
          extraClass: "lg:col-span-2",
          headerExtra: `<span class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(
            `${(report.segments || []).length} segmen`
          )}</span>`
        }
      )}
      ${card("Proyeksi", renderProjection(projection, summary))}
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      ${card("Rincian Segmen", renderSegmentTable(report.segments || [], efficiency), {
        extraClass: "lg:col-span-2",
        headerExtra: `<span class="text-[10px] text-slate-500 tabular-nums">terbaru di atas</span>`
      })}
      ${card("Segmen Menyimpang", renderAnomalies(report.anomalies || []))}
    </div>
  `;
}
