import { VEHICLE_TYPE_BADGE } from "../../utils/component-rules.js";
import { formatDateID, formatDurationDaysID } from "../../utils/date.js";
import { escapeHtml } from "../../utils/dom.js";
import { formatNumber } from "../../utils/metrics.js";
import { STATUS_TONES, statusBadge, statusTone } from "../../utils/ui-tokens.js";

export { renderOilReminderCard } from "../shared/oil-reminder-view.js";

/**
 * @param {import("../../types.js").ServiceReminderStatus} status
 * @returns {(typeof STATUS_TONES)[keyof typeof STATUS_TONES]}
 */
function themeFor(status) {
  return statusTone(status);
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
      badgeClass: theme.badge,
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
      badgeClass: theme.badge,
      statusText: parts.length ? `Segera • ${parts.join(" • ")}` : "Segera servis"
    };
  }

  if (row.status === "scheduled") {
    const parts = [];
    if (row.remainingKm !== null) parts.push(`${formatNumber(row.remainingKm, 0)} km`);
    if (row.remainingDays !== null) parts.push(formatDurationDaysID(row.remainingDays));
    return {
      badgeClass: theme.badge,
      statusText: parts.length ? `Aman • ${parts.join(" • ")}` : "Aman"
    };
  }

  return { badgeClass: theme.badge, statusText: "Belum ada riwayat" };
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
  const { statusText } = resolveReminderBadge(row);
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
        `<span class="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">${escapeHtml(
          chip
        )}</span>`
    )
    .join("");

  return `
    <article class="relative overflow-hidden rounded-xl border ${theme.card} pl-3.5 pr-3.5 py-3 transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <span class="absolute inset-y-0 left-0 w-1 ${theme.accent}"></span>
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <p class="text-sm font-bold text-slate-900 break-words dark:text-slate-100">${escapeHtml(row.categoryName)}</p>
          <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
            ${escapeHtml(typeInfo.label)}
          </span>
          <span class="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700 dark:bg-slate-700 dark:text-slate-200">
            ${escapeHtml(row.badgeLabel)}
          </span>
        </div>
        ${statusBadge(row.status, statusText, "text-[11px]")}
      </div>

      <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${escapeHtml(historyLine)}</p>

      <div class="mt-2 flex items-center gap-2">
        <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
          <div class="${theme.bar} h-full rounded-full transition-all" style="width: ${barWidth}%"></div>
        </div>
        <span class="shrink-0 text-[10px] font-bold text-slate-500 tabular-nums dark:text-slate-400">${wearPct}%</span>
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
    return `<p class="col-span-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">Belum ada aturan komponen untuk kendaraan ini.</p>`;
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
                <p class="text-sm font-semibold text-slate-900 break-words dark:text-slate-100">${escapeHtml(
                  rule.category_name
                )}</p>
                <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
                  ${escapeHtml(typeInfo.label)}
                </span>
              </div>
              ${
                rule.description
                  ? `<p class="mt-0.5 text-[11px] text-slate-500 break-words dark:text-slate-400">${escapeHtml(
                      rule.description
                    )}</p>`
                  : ""
              }
              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                ${
                  chips.length
                    ? `<span class="rounded-md bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 tabular-nums ring-1 ring-sky-100 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30">Tiap ${escapeHtml(
                        chips.join(" / ")
                      )}</span>`
                    : `<span class="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">Tanpa batas baku</span>`
                }
                <span class="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 tabular-nums ring-1 ring-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">Warn ${warnPct}%</span>
                <span class="rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 tabular-nums ring-1 ring-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30">Crit ${critPct}%</span>
              </div>
            </li>
          `;
        })
        .join("");

      return `
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-sky-500/40">
          <div class="flex items-center justify-between gap-2">
            <span class="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white dark:bg-slate-700">
              ${escapeHtml(badge)}
            </span>
            <span class="text-[11px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">${groupRules.length} komponen</span>
          </div>
          ${
            badgeLabels[badge] && badgeLabels[badge] !== badge
              ? `<p class="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">${escapeHtml(badgeLabels[badge])}</p>`
              : ""
          }
          <ul class="mt-1 divide-y divide-slate-100 dark:divide-slate-800">${rowsHtml}</ul>
        </div>
      `;
    })
    .join("");
}
