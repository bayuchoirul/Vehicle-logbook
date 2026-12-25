import { formatDateID } from "../../../utils/date.js";
import { escapeHtml } from "../../../utils/dom.js";
import { formatIDR, formatLiters, formatNumber } from "../../../utils/metrics.js";
import { miniStat, money } from "./formatters.js";

/**
 * Detail sections for the fuel consumption report: price-per-liter trend,
 * per-segment list, and anomaly alerts.
 *
 * @module controllers/dashboard/fuel-consumption/sections-detail
 */

const MAX_TABLE_ROWS = 20;
const MAX_PRICE_POINTS = 14;

/**
 * @param {any} priceTrend
 * @returns {string}
 */
export function renderPriceTrend(priceTrend) {
  const points = Array.isArray(priceTrend?.points) ? priceTrend.points : [];
  if (!points.length) {
    return `<p class="text-xs text-slate-500">Belum ada harga per liter yang tercatat.</p>`;
  }

  const recent = points.slice(-MAX_PRICE_POINTS);
  const prices = recent.map((point) => Number(point.price) || 0);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;

  const bars = recent
    .map((point) => {
      const price = Number(point.price) || 0;
      const height = Math.max(8, Math.round(((price - min) / span) * 100));
      return `<div class="flex-1 rounded-t bg-sky-400/80" style="height: ${height}%" title="${escapeHtml(
        `${formatDateID(point.date)} • ${formatIDR(price)}/L`
      )}"></div>`;
    })
    .join("");

  const change = Number(priceTrend?.change_pct);
  const hasChange = Number.isFinite(change);

  return `
    <div class="mt-2 flex h-16 items-end gap-0.5 rounded-lg bg-slate-50 px-1.5 py-1.5">${bars}</div>
    <div class="mt-2 grid grid-cols-2 gap-2">
      ${miniStat("Terendah", `${money(priceTrend?.min)}/L`)}
      ${miniStat("Tertinggi", `${money(priceTrend?.max)}/L`)}
    </div>
    <div class="mt-2 flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 ${
      hasChange
        ? change > 0
          ? "bg-rose-50 text-rose-700"
          : "bg-emerald-50 text-emerald-700"
        : "bg-slate-50 text-slate-600"
    }">
      <span class="text-[10px] font-semibold uppercase tracking-wide">Perubahan harga</span>
      <span class="text-xs font-bold tabular-nums">${
        hasChange ? `${change > 0 ? "+" : ""}${formatNumber(change, 1)}%` : "—"
      }</span>
    </div>
  `;
}

/**
 * Detailed per-segment rows. Rendered as divs (not a table) so it stays
 * responsive; the best and worst segments are highlighted.
 *
 * @param {any[]} segments
 * @param {any} efficiency
 * @returns {string}
 */
export function renderSegmentTable(segments, efficiency) {
  if (!segments.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen full-to-full yang bisa dihitung.</p>`;
  }

  const best = Number(efficiency?.km_per_liter_best);
  const worst = Number(efficiency?.km_per_liter_worst);
  const rows = segments.slice(-MAX_TABLE_ROWS).reverse();

  const body = rows
    .map((seg) => {
      const value = Number(seg.km_per_liter) || 0;
      const isBest = Number.isFinite(best) && value === best;
      const isWorst = Number.isFinite(worst) && value === worst && best !== worst;
      const tone = isBest
        ? "border-emerald-200 bg-emerald-50/60"
        : isWorst
          ? "border-rose-200 bg-rose-50/60"
          : "border-slate-200 bg-white";

      return `
        <div class="rounded-lg border ${tone} px-2.5 py-2">
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-bold text-slate-800 tabular-nums">${escapeHtml(
              formatDateID(seg.end_date)
            )}</p>
            <span class="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200 tabular-nums">
              ${formatNumber(value, 2)} km/L
            </span>
          </div>
          <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 tabular-nums">
            <span>${formatNumber(seg.distance_km, 0)} km</span>
            <span>•</span>
            <span>${formatLiters(seg.liters)}</span>
            <span>•</span>
            <span>${money(seg.cost_per_km)}/km</span>
            ${seg.brand ? `<span>•</span><span class="font-semibold text-slate-600">${escapeHtml(seg.brand)}</span>` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  const truncated =
    segments.length > MAX_TABLE_ROWS
      ? `<p class="mt-2 text-[10px] text-slate-400">Menampilkan ${MAX_TABLE_ROWS} segmen terbaru dari ${segments.length}.</p>`
      : "";

  return `<div class="mt-2 max-h-72 space-y-1.5 overflow-y-auto pr-1">${body}</div>${truncated}`;
}

/**
 * @param {any[]} anomalies
 * @returns {string}
 */
export function renderAnomalies(anomalies) {
  const rows = Array.isArray(anomalies) ? anomalies : [];
  if (!rows.length) {
    return `<p class="text-xs text-slate-500">Tidak ada segmen yang menyimpang jauh.</p>`;
  }

  return `
    <ul class="mt-2 space-y-2">
      ${rows
        .slice(0, 5)
        .map((item) => {
          const below = item.direction === "below";
          const deviation = Number(item.deviation_pct);
          return `
            <li class="rounded-lg border px-2.5 py-2 ${
              below ? "border-rose-200 bg-rose-50/60" : "border-emerald-200 bg-emerald-50/60"
            }">
              <div class="flex items-center justify-between gap-2">
                <p class="text-[11px] font-bold text-slate-800 tabular-nums">${escapeHtml(
                  formatDateID(item.end_date)
                )}</p>
                <span class="text-[10px] font-bold tabular-nums ${
                  below ? "text-rose-700" : "text-emerald-700"
                }">${Number.isFinite(deviation) ? `${deviation > 0 ? "+" : ""}${formatNumber(deviation, 1)}%` : "—"}</span>
              </div>
              <p class="text-[10px] text-slate-500 tabular-nums">${formatNumber(
                item.km_per_liter,
                2
              )} km/L • z ${formatNumber(item.z_score, 2)}</p>
            </li>
          `;
        })
        .join("")}
    </ul>
  `;
}
