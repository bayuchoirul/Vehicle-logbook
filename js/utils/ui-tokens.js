import { escapeHtml } from "./dom.js";

/**
 * Single source of truth for status colours. Every badge, bar, and accent in
 * the app resolves through this map so a palette change happens in one place.
 *
 * @typedef {Object} StatusTone
 * @property {string} badge
 * @property {string} bar
 * @property {string} accent
 * @property {string} card
 * @property {string} label
 */

/** @type {Record<string, StatusTone>} */
export const STATUS_TONES = {
  overdue: {
    badge: "bg-rose-100 text-rose-700",
    bar: "bg-rose-500",
    accent: "bg-rose-500",
    card: "border-rose-200 bg-rose-50/40",
    label: "Terlambat"
  },
  "due-soon": {
    badge: "bg-amber-100 text-amber-800",
    bar: "bg-amber-500",
    accent: "bg-amber-500",
    card: "border-amber-200 bg-amber-50/40",
    label: "Segera Servis"
  },
  "due-today": {
    badge: "bg-amber-100 text-amber-800",
    bar: "bg-amber-500",
    accent: "bg-amber-500",
    card: "border-amber-200 bg-amber-50/40",
    label: "Jatuh Tempo"
  },
  scheduled: {
    badge: "bg-emerald-100 text-emerald-700",
    bar: "bg-emerald-500",
    accent: "bg-emerald-500",
    card: "border-slate-200 bg-white",
    label: "Terjadwal"
  },
  good: {
    badge: "bg-emerald-100 text-emerald-700",
    bar: "bg-emerald-500",
    accent: "bg-emerald-500",
    card: "border-emerald-200 bg-emerald-50/40",
    label: "Baik"
  },
  info: {
    badge: "bg-sky-100 text-sky-700",
    bar: "bg-sky-500",
    accent: "bg-sky-500",
    card: "border-sky-200 bg-sky-50/40",
    label: "Info"
  },
  warning: {
    badge: "bg-amber-100 text-amber-800",
    bar: "bg-amber-500",
    accent: "bg-amber-500",
    card: "border-amber-200 bg-amber-50/40",
    label: "Perhatian"
  },
  critical: {
    badge: "bg-rose-100 text-rose-700",
    bar: "bg-rose-500",
    accent: "bg-rose-500",
    card: "border-rose-200 bg-rose-50/40",
    label: "Kritis"
  },
  neutral: {
    badge: "bg-slate-200/80 text-slate-700",
    bar: "bg-slate-300",
    accent: "bg-slate-300",
    card: "border-slate-200 bg-slate-50/60",
    label: "Netral"
  },
  "no-history": {
    badge: "bg-slate-200/80 text-slate-700",
    bar: "bg-slate-300",
    accent: "bg-slate-300",
    card: "border-slate-200 bg-slate-50/60",
    label: "Tanpa Riwayat"
  }
};

/**
 * @param {string | null | undefined} status
 * @returns {StatusTone}
 */
export function statusTone(status) {
  return STATUS_TONES[String(status || "")] || STATUS_TONES.neutral;
}

/**
 * Renders a pill badge using the shared palette.
 *
 * @param {string | null | undefined} status
 * @param {string} text
 * @param {string} [extraClass=""]
 * @returns {string}
 */
export function statusBadge(status, text, extraClass = "") {
  const tone = statusTone(status);
  return `<span class="rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${tone.badge} ${extraClass}">${escapeHtml(
    text
  )}</span>`;
}

/**
 * Renders a compact label/value tile.
 *
 * @param {{ label: string, value: string, hint?: string, tone?: string }} params
 * @returns {string}
 */
export function statTile({ label, value, hint = "", tone = "" }) {
  const accent = tone ? statusTone(tone).accent : "";
  return `
    <div class="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
      ${accent ? `<span class="absolute inset-x-0 top-0 h-0.5 ${accent}"></span>` : ""}
      <p class="text-[10px] font-semibold uppercase tracking-wide text-slate-500">${escapeHtml(label)}</p>
      <p class="mt-0.5 text-base font-bold text-slate-900 tabular-nums break-words">${escapeHtml(value)}</p>
      ${hint ? `<p class="mt-0.5 text-[10px] text-slate-500">${escapeHtml(hint)}</p>` : ""}
    </div>
  `;
}
