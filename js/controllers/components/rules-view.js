import { VEHICLE_TYPE_BADGE } from "../../utils/component-rules.js";
import { formatDateID, formatDurationDaysID } from "../../utils/date.js";
import { escapeHtml } from "../../utils/dom.js";
import { formatNumber } from "../../utils/metrics.js";

export { renderOilReminderCard } from "../shared/oil-reminder-view.js";

const STATUS_THEME = {
  overdue: {
    pill: "bg-rose-100 text-rose-700",
    bar: "bg-rose-500",
    accent: "bg-rose-500",
    card: "border-rose-200 bg-rose-50/40",
    label: "Terlambat"
  },
  "due-soon": {
    pill: "bg-amber-100 text-amber-800",
    bar: "bg-amber-500",
    accent: "bg-amber-500",
    card: "border-amber-200 bg-amber-50/40",
    label: "Segera Servis"
  },
  scheduled: {
    pill: "bg-emerald-100 text-emerald-700",
    bar: "bg-emerald-500",
    accent: "bg-emerald-500",
    card: "border-slate-200 bg-white",
    label: "Terjadwal"
  },
  "no-history": {
    pill: "bg-slate-200/80 text-slate-700",
    bar: "bg-slate-300",
    accent: "bg-slate-300",
    card: "border-slate-200 bg-slate-50/60",
    label: "Tanpa Riwayat"
  }
};

/**
 * @param {import("../../types.js").ServiceReminderStatus} status
 * @returns {(typeof STATUS_THEME)[keyof typeof STATUS_THEME]}
 */
function themeFor(status) {
  return STATUS_THEME[status] || STATUS_THEME["no-history"];
}

/**
 * @param {import("../../types.js").RuleServiceReminder} row
 * @returns {{ badgeClass: string, statusText: string }}
 */
export function resolveReminderBadge(row) {
  const theme = themeFor(row.status);

  if (row.status === "overdue") {
    const parts = [];
    if (row.remainingKm !== null && row.remainingKm < 0) {
      parts.push(`lewat ${formatNumber(Math.abs(row.remainingKm), 0)} km`);
    }
    if (row.remainingDays !== null && row.remainingDays < 0) {
      parts.push(`lewat ${formatDurationDaysID(Math.abs(row.remainingDays))}`);
    }
    return {
      badgeClass: theme.pill,
      statusText: parts.length ? `Terlambat • ${parts.join(" • ")}` : "Terlambat"
    };
  }

  if (row.status === "due-soon") {
    const parts = [];
    if (row.remainingKm !== null) parts.push(`sisa ${formatNumber(row.remainingKm, 0)} km`);
    if (row.remainingDays !== null) {
      parts.push(
        row.remainingDays === 0
          ? "jatuh tempo hari ini"
          : `sisa ${formatDurationDaysID(row.remainingDays)}`
      );
    }
    return {
      badgeClass: theme.pill,
      statusText: parts.length ? `Segera • ${parts.join(" • ")}` : "Segera servis"
    };
  }

  if (row.status === "scheduled") {
    const parts = [];
    if (row.remainingKm !== null) parts.push(`${formatNumber(row.remainingKm, 0)} km`);
    if (row.remainingDays !== null) parts.push(formatDurationDaysID(row.remainingDays));
    return {
      badgeClass: theme.pill,
      statusText: parts.length ? `Aman • ${parts.join(" • ")}` : "Aman"
    };
  }

  return { badgeClass: theme.pill, statusText: "Belum ada riwayat" };
}

/**
 * Percentage of components that are neither overdue nor due soon.
 *
 * @param {import("../../types.js").RuleServiceReminder[]} rows
 * @returns {number}
 */
export function computeHealthScore(rows = []) {
  if (!rows.length) return 100;
  const healthy = rows.filter(
    (row) => row.status === "scheduled" || row.status === "no-history"
  ).length;
  return Math.round((healthy / rows.length) * 100);
}

/**
 * @param {number} score
 * @returns {string}
 */
export function renderHealthRing(score) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dash = (pct / 100) * circumference;

  return `
    <svg viewBox="0 0 80 80" class="h-20 w-20 -rotate-90" aria-hidden="true">
      <circle cx="40" cy="40" r="${radius}" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="8" />
      <circle
        cx="40" cy="40" r="${radius}" fill="none" stroke="white" stroke-width="8"
        stroke-linecap="round"
        stroke-dasharray="${dash.toFixed(1)} ${(circumference - dash).toFixed(1)}"
      />
    </svg>
    <span class="absolute inset-0 grid place-items-center text-sm font-bold tabular-nums">${pct}%</span>
  `;
}

/**
 * @param {import("../../types.js").RuleServiceReminder} row
 * @returns {string}
 */
export function renderReminderCard(row) {
  const theme = themeFor(row.status);
  const { badgeClass, statusText } = resolveReminderBadge(row);
  const typeInfo = VEHICLE_TYPE_BADGE[row.vehicleType] || VEHICLE_TYPE_BADGE.all;

  const wearPct = Math.max(0, Math.min(100, Math.round(Number(row.peakWearPct) || 0)));
  const barWidth = Math.max(3, wearPct);

  const historyLine = row.hasServiceHistory
    ? `Servis terakhir ${formatDateID(row.lastServiceDate)} • ${formatNumber(
        row.lastServiceOdo,
        0
      )} km`
    : "Belum ada catatan servis untuk komponen ini";

  /** @type {string[]} */
  const chips = [];
  if (row.nextDueKm !== null) chips.push(`Target ${formatNumber(row.nextDueKm, 0)} km`);
  if (row.nextDueDate) chips.push(`Target ${formatDateID(row.nextDueDate)}`);
  if (row.maxKm > 0) chips.push(`Interval ${formatNumber(row.maxKm, 0)} km`);
  if (row.maxMonths > 0) chips.push(`Interval ${row.maxMonths} bln`);

  const chipsHtml = chips
    .map(
      (chip) =>
        `<span class="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums ring-1 ring-slate-200">${escapeHtml(
          chip
        )}</span>`
    )
    .join("");

  return `
    <article class="relative overflow-hidden rounded-xl border ${theme.card} pl-3.5 pr-3.5 py-3 transition hover:shadow-sm">
      <span class="absolute inset-y-0 left-0 w-1 ${theme.accent}"></span>
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <p class="text-sm font-bold text-slate-900 break-words">${escapeHtml(row.categoryName)}</p>
          <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
            ${escapeHtml(typeInfo.label)}
          </span>
          <span class="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700">
            ${escapeHtml(row.badgeLabel)}
          </span>
        </div>
        <span class="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${badgeClass}">
          ${escapeHtml(statusText)}
        </span>
      </div>

      <p class="mt-1 text-xs text-slate-500">${escapeHtml(historyLine)}</p>

      <div class="mt-2 flex items-center gap-2">
        <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/80">
          <div class="${theme.bar} h-full rounded-full transition-all" style="width: ${barWidth}%"></div>
        </div>
        <span class="shrink-0 text-[10px] font-bold text-slate-500 tabular-nums">${wearPct}%</span>
      </div>

      ${
        chipsHtml
          ? `<div class="mt-2 flex flex-wrap gap-1.5">${chipsHtml}</div>`
          : ""
      }
    </article>
  `;
}

/**
 * Groups rules by badge label and renders one card per group.
 *
 * @param {import("../../types.js").VehicleComponentRule[]} rules
 * @param {Record<string, string>} badgeLabels
 * @returns {string}
 */
export function buildRuleGroupCards(rules, badgeLabels = {}) {
  if (!rules.length) {
    return `<p class="col-span-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">Belum ada aturan komponen untuk kendaraan ini.</p>`;
  }

  /** @type {Map<string, import("../../types.js").VehicleComponentRule[]>} */
  const groups = new Map();
  for (const rule of rules) {
    const key = String(rule.badge_label || "LAINNYA");
    const list = groups.get(key) || [];
    list.push(rule);
    groups.set(key, list);
  }

  return [...groups.entries()]
    .map(([badge, groupRules]) => {
      const rowsHtml = groupRules
        .map((rule) => {
          const maxKm = Number(rule.default_max_km ?? rule.interval_km ?? 0);
          const maxMonths = Number(rule.default_max_months ?? rule.interval_months ?? 0);
          const warnPct = Number(rule.warn_threshold_pct ?? 75);
          const critPct = Number(rule.crit_threshold_pct ?? 90);
          const normalizedType = String(rule.vehicle_type || "all").trim().toLowerCase();
          const typeInfo = VEHICLE_TYPE_BADGE[normalizedType] || VEHICLE_TYPE_BADGE.all;

          /** @type {string[]} */
          const chips = [];
          if (maxKm > 0) chips.push(`${formatNumber(maxKm, 0)} km`);
          if (maxMonths > 0) chips.push(`${maxMonths} bln`);

          return `
            <li class="py-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-sm font-semibold text-slate-900 break-words">${escapeHtml(
                  rule.category_name
                )}</p>
                <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
                  ${escapeHtml(typeInfo.label)}
                </span>
              </div>
              ${
                rule.description
                  ? `<p class="mt-0.5 text-[11px] text-slate-500 break-words">${escapeHtml(
                      rule.description
                    )}</p>`
                  : ""
              }
              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                ${
                  chips.length
                    ? `<span class="rounded-md bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 tabular-nums ring-1 ring-sky-100">Tiap ${escapeHtml(
                        chips.join(" / ")
                      )}</span>`
                    : `<span class="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">Tanpa batas baku</span>`
                }
                <span class="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 tabular-nums ring-1 ring-amber-100">Warn ${warnPct}%</span>
                <span class="rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 tabular-nums ring-1 ring-rose-100">Crit ${critPct}%</span>
              </div>
            </li>
          `;
        })
        .join("");

      return `
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs transition hover:border-sky-200">
          <div class="flex items-center justify-between gap-2">
            <span class="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">
              ${escapeHtml(badge)}
            </span>
            <span class="text-[11px] font-semibold text-slate-500 tabular-nums">${groupRules.length} komponen</span>
          </div>
          <p class="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            ${escapeHtml(badgeLabels[badge] || badge)}
          </p>
          <ul class="mt-1 divide-y divide-slate-100">${rowsHtml}</ul>
        </div>
      `;
    })
    .join("");
}
