import { formatDateID, formatMonthYearID } from "../../utils/date.js";
import { escapeHtml, qs } from "../../utils/dom.js";
import { buildLogTimeline, groupTimelineByMonth } from "../../utils/log-timeline.js";
import {
  MAINTENANCE_CATEGORIES,
  formatIDR,
  formatLiters,
  formatNumber
} from "../../utils/metrics.js";
import { state } from "./state.js";

/**
 * Row, summary chip, and timeline list renderers for the logs page.
 *
 * @module controllers/logs/rows
 */

/**
 * @param {"fuel" | "maint"} kind
 * @param {string} id
 * @returns {string}
 */
export function renderAdminActions(kind, id) {
  if (!state.isAdmin) return "";
  const safeId = escapeHtml(id);
  return `
    <button
      type="button"
      data-edit-${kind}="${safeId}"
      class="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
    >
      Edit
    </button>
    <button
      type="button"
      data-delete-${kind}="${safeId}"
      class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
    >
      Hapus
    </button>
  `;
}

/**
 * @param {{
 *   kindBadgeHtml: string,
 *   title: string,
 *   badgesHtml: string,
 *   metaLine: string,
 *   cost: number,
 *   adminActionsHtml: string
 * }} params
 * @returns {string}
 */
export function renderLogRow({ kindBadgeHtml, title, badgesHtml, metaLine, cost, adminActionsHtml }) {
  return `
    <div class="-mx-2 flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3.5 transition duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/40">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          ${kindBadgeHtml}
          <p class="text-sm font-bold text-slate-900 dark:text-slate-100">${escapeHtml(title)}</p>
          ${badgesHtml}
        </div>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${metaLine}</p>
      </div>
      <div class="flex items-center gap-2">
        <p class="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">${escapeHtml(formatIDR(cost))}</p>
        ${adminActionsHtml}
      </div>
    </div>
  `;
}

export function renderSummary() {
  const container = qs("#logs-summary");
  if (!container) return;

  const fuelCount = state.fuelLogs.length;
  const maintCount = state.maintenanceLogs.length;
  const totalCost =
    state.fuelLogs.reduce((acc, log) => acc + (Number(log.total_cost) || 0), 0) +
    state.maintenanceLogs.reduce((acc, log) => acc + (Number(log.total_cost) || 0), 0);

  /**
   * @param {string} dot
   * @param {string} classes
   * @param {string} text
   */
  const chip = (dot, classes, text) =>
    `<span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold tabular-nums ${classes}">
       <span class="h-1.5 w-1.5 rounded-full ${dot}"></span>${escapeHtml(text)}
     </span>`;

  container.innerHTML = [
    chip("bg-sky-500", "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", `BBM ${fuelCount}`),
    chip("bg-amber-500", "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300", `Servis ${maintCount}`),
    chip("bg-slate-400", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300", `Total ${formatIDR(totalCost)}`)
  ].join("");
}

/**
 * @param {import("../../types.js").FuelLog} f
 * @returns {string}
 */
export function buildFuelRow(f) {
  const badgesHtml = `
    <span class="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
      ${formatLiters(f.liters)}
    </span>
    ${
      f.is_full_tank
        ? `<span class="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">Full Tank</span>`
        : ""
    }
  `;
  const metaLine = `${escapeHtml(formatDateID(f.logged_at))} • ${formatNumber(
    f.odometer_km,
    0
  )} km${f.station_name ? ` • ${escapeHtml(f.station_name)}` : ""}`;

  return renderLogRow({
    kindBadgeHtml: `<span class="rounded-md bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white dark:bg-sky-500 dark:text-slate-900">BBM</span>`,
    title: f.fuel_brand || "BBM",
    badgesHtml,
    metaLine,
    cost: f.total_cost,
    adminActionsHtml: renderAdminActions("fuel", f.id)
  });
}

/**
 * @param {import("../../types.js").MaintenanceLog} m
 * @returns {string}
 */
export function buildMaintRow(m) {
  const catLabel = MAINTENANCE_CATEGORIES[m.category] || m.category;
  const badgesHtml = `
    <span class="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
      ${escapeHtml(catLabel)}
    </span>
  `;
  const metaLine = `${escapeHtml(formatDateID(m.logged_at))} • ${formatNumber(
    m.odometer_km,
    0
  )} km${m.workshop_name ? ` • ${escapeHtml(m.workshop_name)}` : ""}${
    m.next_due_km ? ` • Next: ${formatNumber(m.next_due_km, 0)} km` : ""
  }`;

  return renderLogRow({
    kindBadgeHtml: `<span class="rounded-md bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white dark:bg-amber-400 dark:text-slate-900">Servis</span>`,
    title: m.title,
    badgesHtml,
    metaLine,
    cost: m.total_cost,
    adminActionsHtml: renderAdminActions("maint", m.id)
  });
}

export function renderDateRangeReset() {
  const reset = qs("#logs-date-reset");
  if (!reset) return;
  reset.classList.toggle("hidden", !state.dateFrom && !state.dateTo);
}

export function renderLogsList() {
  const container = qs("#logs-list-container");
  if (!container) return;

  const timeline = buildLogTimeline({
    fuelLogs: state.fuelLogs,
    maintenanceLogs: state.maintenanceLogs,
    searchQuery: state.searchQuery,
    dateFrom: state.dateFrom,
    dateTo: state.dateTo
  });

  if (!timeline.length) {
    container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Tidak ada catatan BBM atau servis yang cocok.</p>`;
    return;
  }

  container.innerHTML = groupTimelineByMonth(timeline)
    .map(
      (group) => `
        <div class="flex items-center justify-between gap-2 pt-3 pb-1">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            ${escapeHtml(group.monthKey ? formatMonthYearID(group.monthKey) : "Tanpa tanggal")}
          </p>
          <span class="text-[11px] font-semibold text-slate-400 tabular-nums dark:text-slate-500">
            ${group.entries.length} catatan
          </span>
        </div>
        ${group.entries
          .map((entry) =>
            entry.kind === "fuel"
              ? buildFuelRow(/** @type {import("../../types.js").FuelLog} */ (entry.log))
              : buildMaintRow(/** @type {import("../../types.js").MaintenanceLog} */ (entry.log))
          )
          .join("")}
      `
    )
    .join("");
}
