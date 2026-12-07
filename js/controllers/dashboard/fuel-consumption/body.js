import { formatDateID } from "../../../utils/date.js";
import { escapeHtml } from "../../../utils/dom.js";
import { formatIDR, formatLiters, formatNumber } from "../../../utils/metrics.js";
import { statTile, statusTone } from "../../../utils/ui-tokens.js";
import { renderSparkline } from "./sparkline.js";

/**
 * Markup for the Python fuel analysis report.
 *
 * @module controllers/dashboard/fuel-consumption/body
 */

const MAX_SEGMENTS_SHOWN = 8;

const CONFIDENCE_LABEL = {
  high: "Akurasi tinggi",
  medium: "Akurasi sedang",
  low: "Akurasi rendah",
  none: "Belum ada data"
};

/**
 * @param {any[]} monthly
 * @returns {string}
 */
function renderMonthlyBars(monthly) {
  if (!monthly.length) {
    return `<p class="text-xs text-slate-500">Belum ada data bulanan.</p>`;
  }

  const maxCost = Math.max(...monthly.map((row) => Number(row.cost) || 0), 1);

  return monthly
    .slice(-6)
    .map((row) => {
      const pct = Math.max(3, Math.round(((Number(row.cost) || 0) / maxCost) * 100));
      return `
        <div class="flex items-center gap-2">
          <span class="w-14 shrink-0 text-[10px] font-semibold text-slate-500">${escapeHtml(row.label)}</span>
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/80">
            <div class="h-full rounded-full bg-sky-500" style="width: ${pct}%"></div>
          </div>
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
 * @returns {string}
 */
function renderBrands(brands) {
  if (!brands.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen per merek BBM.</p>`;
  }

  return brands
    .map(
      (row) => `
      <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
        <div class="min-w-0">
          <p class="truncate text-xs font-semibold text-slate-800">${escapeHtml(row.brand)}</p>
          <p class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(
            formatLiters(row.liters)
          )} • ${row.segments} segmen</p>
        </div>
        <span class="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 tabular-nums">
          ${row.km_per_liter === null ? "—" : `${formatNumber(row.km_per_liter, 2)} km/L`}
        </span>
      </div>
    `
    )
    .join("");
}

/**
 * @param {any[]} insights
 * @returns {string}
 */
function renderInsights(insights) {
  if (!insights.length) {
    return `<p class="text-xs text-slate-500">Belum ada temuan.</p>`;
  }

  return insights
    .map((item) => {
      const dot = statusTone(item.level).bar;
      return `
        <li class="flex items-start gap-2">
          <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dot}"></span>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-slate-800 break-words">${escapeHtml(item.title)}</p>
            <p class="text-[11px] text-slate-500 break-words">${escapeHtml(item.detail)}</p>
          </div>
        </li>
      `;
    })
    .join("");
}

/**
 * @param {any[]} segments
 * @returns {string}
 */
function renderSegments(segments) {
  if (!segments.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen full-to-full yang bisa dihitung.</p>`;
  }

  const rows = segments
    .slice(-MAX_SEGMENTS_SHOWN)
    .reverse()
    .map(
      (seg) => `
      <tr class="border-b border-slate-100 last:border-0">
        <td class="py-2 pr-2 text-[11px] text-slate-600 tabular-nums whitespace-nowrap">${escapeHtml(
          formatDateID(seg.end_date)
        )}</td>
        <td class="py-2 pr-2 text-right text-[11px] text-slate-700 tabular-nums">${escapeHtml(
          formatNumber(seg.distance_km, 0)
        )}</td>
        <td class="py-2 pr-2 text-right text-[11px] text-slate-700 tabular-nums">${escapeHtml(
          formatNumber(seg.liters, 2)
        )}</td>
        <td class="py-2 pr-2 text-right text-[11px] font-bold text-sky-700 tabular-nums">${escapeHtml(
          formatNumber(seg.km_per_liter, 2)
        )}</td>
        <td class="py-2 text-right text-[11px] text-slate-700 tabular-nums">${escapeHtml(
          formatIDR(seg.cost_per_km)
        )}</td>
      </tr>
    `
    )
    .join("");

  return `
    <div class="overflow-x-auto">
      <table class="w-full min-w-[420px] border-collapse text-left">
        <thead>
          <tr class="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
            <th class="py-1.5 pr-2 font-semibold">Tanggal</th>
            <th class="py-1.5 pr-2 text-right font-semibold">Km</th>
            <th class="py-1.5 pr-2 text-right font-semibold">Liter</th>
            <th class="py-1.5 pr-2 text-right font-semibold">km/L</th>
            <th class="py-1.5 text-right font-semibold">Rp/km</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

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
      </div>

      <div class="lg:col-span-2">
        <div class="rounded-xl border border-slate-200 bg-white p-3">
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-semibold text-slate-600">Tren km/L per Segmen</p>
            <span class="text-[10px] font-semibold ${trendClass}">${escapeHtml(trendLabel)}</span>
          </div>
          <div class="mt-1">${renderSparkline(report.segments || [])}</div>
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
      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Pengeluaran Bulanan</p>
        <div class="mt-2 space-y-1.5">${renderMonthlyBars(report.monthly || [])}</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Efisiensi per Merek BBM</p>
        <div class="mt-2 space-y-1.5">${renderBrands(report.brands || [])}</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Temuan Otomatis</p>
        <ul class="mt-2 space-y-2">${renderInsights(report.insights || [])}</ul>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-[11px] font-semibold text-slate-600">Segmen Full-to-Full Terakhir</p>
          <span class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(
            `${(report.segments || []).length} segmen`
          )}</span>
        </div>
        <div class="mt-2">${renderSegments(report.segments || [])}</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Proyeksi</p>
        <dl class="mt-2 space-y-1.5 text-[11px]">
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Jarak per tangki</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.estimated_range_km === null
                ? "—"
                : `${escapeHtml(formatNumber(projection.estimated_range_km, 0))} km`
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Biaya per bulan</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.avg_monthly_cost === null ? "—" : escapeHtml(formatIDR(projection.avg_monthly_cost))
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Estimasi per tahun</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.estimated_yearly_cost === null
                ? "—"
                : escapeHtml(formatIDR(projection.estimated_yearly_cost))
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Harga rata-rata</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              summary.avg_price_per_liter === null
                ? "—"
                : `${escapeHtml(formatIDR(summary.avg_price_per_liter))}/L`
            }</dd>
          </div>
        </dl>
      </div>
    </div>
  `;
}
