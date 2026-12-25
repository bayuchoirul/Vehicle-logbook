import { escapeHtml } from "../../../utils/dom.js";
import { formatIDR, formatNumber } from "../../../utils/metrics.js";

/**
 * Shared labels, palettes, and small card/stat markup helpers for the Python
 * fuel consumption report.
 *
 * @module controllers/dashboard/fuel-consumption/formatters
 */

export const CONFIDENCE_LABEL = {
  high: "Akurasi tinggi",
  medium: "Akurasi sedang",
  low: "Akurasi rendah",
  none: "Belum ada data"
};

export const VOLATILITY_LABEL = {
  "very-stable": "Sangat stabil",
  stable: "Stabil",
  moderate: "Cukup fluktuatif",
  volatile: "Fluktuatif",
  unknown: "Data kurang"
};

export const VOLATILITY_TONE = {
  "very-stable": "bg-emerald-100 text-emerald-700",
  stable: "bg-emerald-100 text-emerald-700",
  moderate: "bg-amber-100 text-amber-800",
  volatile: "bg-rose-100 text-rose-700",
  unknown: "bg-slate-100 text-slate-600"
};

export const GRADE_TONE = {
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
export function num(value, decimals = 2, suffix = "") {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return `${formatNumber(Number(value), decimals)}${suffix}`;
}

/**
 * @param {number | null | undefined} value
 * @returns {string}
 */
export function money(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return formatIDR(Number(value));
}

/**
 * @param {string} label
 * @param {string} value
 * @param {string} [hint]
 * @returns {string}
 */
export function miniStat(label, value, hint = "") {
  return `
    <div class="rounded-lg bg-slate-50 px-2.5 py-2">
      <p class="text-[10px] font-semibold uppercase tracking-wide text-slate-400">${escapeHtml(label)}</p>
      <p class="mt-0.5 text-xs font-bold text-slate-900 tabular-nums">${escapeHtml(value)}</p>
      ${hint ? `<p class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(hint)}</p>` : ""}
    </div>
  `;
}

/**
 * One analysis card: bordered white panel with a small section title.
 *
 * @param {string} title
 * @param {string} body
 * @param {{ extraClass?: string, headerExtra?: string }} [options]
 * @returns {string}
 */
export function card(title, body, options = {}) {
  const extraClass = options.extraClass || "";
  const headerExtra = options.headerExtra || "";
  return `
    <div class="rounded-xl border border-slate-200 bg-white p-3 ${extraClass}">
      <div class="flex items-center justify-between gap-2">
        <p class="text-[11px] font-semibold text-slate-600">${escapeHtml(title)}</p>
        ${headerExtra}
      </div>
      ${body}
    </div>
  `;
}
