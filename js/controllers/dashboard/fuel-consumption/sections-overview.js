import { formatDateID } from "../../../utils/date.js";
import { escapeHtml } from "../../../utils/dom.js";
import { formatIDR, formatNumber } from "../../../utils/metrics.js";
import { statTile, statusTone } from "../../../utils/ui-tokens.js";
import { GRADE_TONE, miniStat, money, num } from "./formatters.js";

/**
 * Overview cards for the fuel consumption report: score gauge, insights,
 * period comparison, segment summary, and cost/range projection.
 *
 * @module controllers/dashboard/fuel-consumption/sections-overview
 */

const MAX_SEGMENTS_SHOWN = 8;

/**
 * @param {any[]} insights
 * @returns {string}
 */
export function renderInsights(insights) {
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
 * Compact full-to-full segment summary.
 *
 * @param {any[]} segments
 * @returns {string}
 */
export function renderSegmentSummary(segments) {
  if (!segments.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen full-to-full yang bisa dihitung.</p>`;
  }

  const recent = segments.slice(-MAX_SEGMENTS_SHOWN);
  const values = recent.map((seg) => Number(seg.km_per_liter) || 0);
  const best = Math.max(...values);
  const worst = Math.min(...values);
  const last = recent[recent.length - 1];

  const tiles = [
    { label: "Segmen", value: `${segments.length}x` },
    { label: "Terbaik", value: `${formatNumber(best, 2)} km/L` },
    { label: "Terendah", value: `${formatNumber(worst, 2)} km/L` },
    {
      label: "Terakhir",
      value: `${formatNumber(last.km_per_liter, 2)} km/L`,
      hint: formatDateID(last.end_date)
    }
  ];

  return `<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">${tiles
    .map((tile) => statTile(tile))
    .join("")}</div>`;
}

/**
 * Score gauge with the three blended components.
 *
 * @param {{ score?: number | null, grade?: string | null, components?: Record<string, number> }} score
 * @returns {string}
 */
export function renderScoreGauge(score) {
  const value = Number(score?.score);
  const hasScore = Number.isFinite(value);
  const grade = score?.grade || "—";
  const tone = GRADE_TONE[grade] || "bg-slate-400";
  const components = score?.components || {};

  const rows = [
    ["Efisiensi", components.efficiency],
    ["Konsistensi", components.consistency],
    ["Tren", components.trend]
  ]
    .map(([label, raw]) => {
      const pct = Math.max(0, Math.min(100, Number(raw) || 0));
      return `
        <div class="flex items-center gap-2">
          <span class="w-16 shrink-0 text-[10px] font-semibold text-sky-100/80">${escapeHtml(
            String(label)
          )}</span>
          <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
            <div class="h-full rounded-full bg-white/80" style="width: ${pct}%"></div>
          </div>
          <span class="w-7 shrink-0 text-right text-[10px] font-bold tabular-nums">${pct}</span>
        </div>
      `;
    })
    .join("");

  return `
    <div class="mt-3 flex items-center gap-3 rounded-xl bg-white/10 p-2.5 ring-1 ring-white/20">
      <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone} text-lg font-bold text-white">
        ${escapeHtml(grade)}
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-baseline justify-between gap-2">
          <p class="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-100/80">Skor Efisiensi</p>
          <p class="text-sm font-bold tabular-nums">${hasScore ? `${Math.round(value)}/100` : "—"}</p>
        </div>
        <div class="mt-1.5 space-y-1">${rows}</div>
      </div>
    </div>
  `;
}

/**
 * @param {any} comparison
 * @returns {string}
 */
export function renderComparison(comparison) {
  const window = Number(comparison?.window) || 0;
  if (!window) {
    return `<p class="text-xs text-slate-500">Butuh minimal dua periode segmen untuk dibandingkan.</p>`;
  }

  const delta = Number(comparison?.delta_pct);
  const hasDelta = Number.isFinite(delta);
  const improving = hasDelta && delta >= 0;

  return `
    <div class="mt-2 grid grid-cols-2 gap-2">
      ${miniStat(
        `${window} segmen terakhir`,
        num(comparison?.recent_km_per_liter, 2, " km/L")
      )}
      ${miniStat(
        `${window} segmen sebelumnya`,
        num(comparison?.previous_km_per_liter, 2, " km/L")
      )}
    </div>
    <div class="mt-2 flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 ${
      hasDelta
        ? improving
          ? "bg-emerald-50 text-emerald-700"
          : "bg-rose-50 text-rose-700"
        : "bg-slate-50 text-slate-600"
    }">
      <span class="text-[10px] font-semibold uppercase tracking-wide">Perubahan</span>
      <span class="text-xs font-bold tabular-nums">${
        hasDelta ? `${improving ? "+" : ""}${formatNumber(delta, 1)}%` : "—"
      }</span>
    </div>
  `;
}

/**
 * Projection rows: range per tank, days per tank, and cost horizons.
 *
 * @param {any} projection
 * @param {any} summary
 * @returns {string}
 */
export function renderProjection(projection, summary) {
  const rows = [
    [
      "Jarak per tangki",
      projection.estimated_range_km === null || projection.estimated_range_km === undefined
        ? "—"
        : `${formatNumber(projection.estimated_range_km, 0)} km`
    ],
    [
      "Hari per tangki",
      projection.days_per_tank === null || projection.days_per_tank === undefined
        ? "—"
        : `${formatNumber(projection.days_per_tank, 1)} hari`
    ],
    ["Biaya per bulan", money(projection.avg_monthly_cost)],
    ["Biaya per hari", money(projection.cost_per_day)],
    ["Estimasi per tahun", money(projection.estimated_yearly_cost)],
    [
      "Harga rata-rata",
      summary.avg_price_per_liter === null || summary.avg_price_per_liter === undefined
        ? "—"
        : `${formatIDR(summary.avg_price_per_liter)}/L`
    ]
  ];

  return `<dl class="mt-2 space-y-1.5 text-[11px]">${rows
    .map(
      ([label, value]) => `
        <div class="flex items-center justify-between gap-2">
          <dt class="text-slate-500">${escapeHtml(String(label))}</dt>
          <dd class="font-bold text-slate-900 tabular-nums">${escapeHtml(String(value))}</dd>
        </div>
      `
    )
    .join("")}</dl>`;
}
