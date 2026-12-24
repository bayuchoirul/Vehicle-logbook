import { formatDateID } from "../../../utils/date.js";
import { escapeHtml } from "../../../utils/dom.js";
import { formatIDR, formatLiters, formatNumber } from "../../../utils/metrics.js";
import { statTile, statusTone } from "../../../utils/ui-tokens.js";
import { renderTrendChart } from "./chart.js";

/**
 * Markup for the Python fuel analysis report.
 *
 * @module controllers/dashboard/fuel-consumption/body
 */

const MAX_SEGMENTS_SHOWN = 8;
const MAX_TABLE_ROWS = 20;
const MAX_PRICE_POINTS = 14;

const CONFIDENCE_LABEL = {
  high: "Akurasi tinggi",
  medium: "Akurasi sedang",
  low: "Akurasi rendah",
  none: "Belum ada data"
};

const VOLATILITY_LABEL = {
  "very-stable": "Sangat stabil",
  stable: "Stabil",
  moderate: "Cukup fluktuatif",
  volatile: "Fluktuatif",
  unknown: "Data kurang"
};

const VOLATILITY_TONE = {
  "very-stable": "bg-emerald-100 text-emerald-700",
  stable: "bg-emerald-100 text-emerald-700",
  moderate: "bg-amber-100 text-amber-800",
  volatile: "bg-rose-100 text-rose-700",
  unknown: "bg-slate-100 text-slate-600"
};

const GRADE_TONE = {
  A: "bg-emerald-500",
  B: "bg-sky-500",
  C: "bg-amber-500",
  D: "bg-orange-500",
  E: "bg-rose-500"
};

/**
 * @param {number | null | undefined} value
 * @param {number} [decimals=2]
 * @param {string} [suffix=""]
 * @returns {string}
 */
function num(value, decimals = 2, suffix = "") {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return `${formatNumber(Number(value), decimals)}${suffix}`;
}

/**
 * @param {number | null | undefined} value
 * @returns {string}
 */
function money(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return formatIDR(Number(value));
}

/**
 * @param {string} label
 * @param {string} value
 * @param {string} [hint]
 * @returns {string}
 */
function miniStat(label, value, hint = "") {
  return `
    <div class="rounded-lg bg-slate-50 px-2.5 py-2">
      <p class="text-[10px] font-semibold uppercase tracking-wide text-slate-400">${escapeHtml(label)}</p>
      <p class="mt-0.5 text-xs font-bold text-slate-900 tabular-nums">${escapeHtml(value)}</p>
      ${hint ? `<p class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(hint)}</p>` : ""}
    </div>
  `;
}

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
function renderBrands(brands, overall) {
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
 * Compact full-to-full segment summary. The per-segment table was removed from
 * the dashboard because the trend card already plots the same series.
 *
 * @param {any[]} segments
 * @returns {string}
 */
function renderSegmentSummary(segments) {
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
function renderScoreGauge(score) {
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
function renderComparison(comparison) {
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
 * @param {any} consistency
 * @returns {string}
 */
function renderConsistency(consistency) {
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
function renderDistribution(distribution) {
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
 * @param {any} priceTrend
 * @returns {string}
 */
function renderPriceTrend(priceTrend) {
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
 * @param {any[]} weekday
 * @returns {string}
 */
function renderWeekday(weekday) {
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

/**
 * Detailed per-segment rows. Rendered as divs (not a table) so it stays
 * responsive; the best and worst segments are highlighted.
 *
 * @param {any[]} segments
 * @param {any} efficiency
 * @returns {string}
 */
function renderSegmentTable(segments, efficiency) {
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
function renderAnomalies(anomalies) {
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
      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Perbandingan Periode</p>
        ${renderComparison(report.comparison || {})}
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Konsistensi Konsumsi</p>
        ${renderConsistency(report.consistency || {})}
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Distribusi km/L</p>
        ${renderDistribution(report.distribution || {})}
      </div>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Pengeluaran Bulanan</p>
        <div class="mt-2 space-y-1.5">${renderMonthlyBars(report.monthly || [])}</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Efisiensi per Merek BBM</p>
        <div class="mt-2 space-y-1.5">${renderBrands(report.brands || [], kmPerLiter)}</div>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Tren Harga per Liter</p>
        ${renderPriceTrend(report.price_trend || {})}
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Profil per Hari</p>
        ${renderWeekday(report.weekday || [])}
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Temuan Otomatis</p>
        <ul class="mt-2 space-y-2">${renderInsights(report.insights || [])}</ul>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-[11px] font-semibold text-slate-600">Ringkasan Segmen Full-to-Full</p>
          <span class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(
            `${(report.segments || []).length} segmen`
          )}</span>
        </div>
        <div class="mt-2">${renderSegmentSummary(report.segments || [])}</div>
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
            <dt class="text-slate-500">Hari per tangki</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.days_per_tank === null || projection.days_per_tank === undefined
                ? "—"
                : `${escapeHtml(formatNumber(projection.days_per_tank, 1))} hari`
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Biaya per bulan</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.avg_monthly_cost === null ? "—" : escapeHtml(formatIDR(projection.avg_monthly_cost))
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Biaya per hari</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.cost_per_day === null || projection.cost_per_day === undefined
                ? "—"
                : escapeHtml(formatIDR(projection.cost_per_day))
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

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-[11px] font-semibold text-slate-600">Rincian Segmen</p>
          <span class="text-[10px] text-slate-500 tabular-nums">terbaru di atas</span>
        </div>
        ${renderSegmentTable(report.segments || [], efficiency)}
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Segmen Menyimpang</p>
        ${renderAnomalies(report.anomalies || [])}
      </div>
    </div>
  `;
}
