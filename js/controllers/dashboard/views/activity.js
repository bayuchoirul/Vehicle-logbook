import { formatDateID } from "../../../utils/date.js";
import { escapeHtml, qs } from "../../../utils/dom.js";
import { buildLogTimeline } from "../../../utils/log-timeline.js";
import {
  MAINTENANCE_CATEGORIES,
  formatIDR,
  formatLiters,
  formatNumber
} from "../../../utils/metrics.js";

/**
 * Recent activity feed combining fuel and maintenance logs.
 *
 * @module controllers/dashboard/views/activity
 */

const MAX_ACTIVITY_ROWS = 6;

/**
 * @param {import("../../../types.js").FuelLog} log
 * @returns {{ kind: string, badgeClass: string, title: string, subtitle: string, cost: number }}
 */
function describeFuelLog(log) {
  return {
    kind: "BBM",
    badgeClass: "bg-sky-100 text-sky-700",
    title: `${log.fuel_brand || "BBM"} • ${formatLiters(log.liters)}`,
    subtitle: log.station_name || (log.is_full_tank ? "Full tank" : "Isi parsial"),
    cost: Number(log.total_cost)
  };
}

/**
 * @param {import("../../../types.js").MaintenanceLog} log
 * @returns {{ kind: string, badgeClass: string, title: string, subtitle: string, cost: number }}
 */
function describeMaintenanceLog(log) {
  return {
    kind: "Servis",
    badgeClass: "bg-amber-100 text-amber-700",
    title: log.title,
    subtitle: MAINTENANCE_CATEGORIES[log.category] || log.category,
    cost: Number(log.total_cost)
  };
}

/**
 * @param {import("../../../types.js").FuelLog[]} fuelLogs
 * @param {import("../../../types.js").MaintenanceLog[]} maintenanceLogs
 */
export function renderRecentActivity(fuelLogs, maintenanceLogs) {
  const container = qs("#recent-activity-list");
  if (!container) return;

  const rows = buildLogTimeline({ fuelLogs, maintenanceLogs }).slice(0, MAX_ACTIVITY_ROWS);

  if (!rows.length) {
    container.innerHTML = `<p class="py-4 text-sm text-slate-500 dark:text-slate-400">Belum ada catatan BBM atau servis untuk kendaraan ini.</p>`;
    return;
  }

  container.innerHTML = rows
    .map((entry) => {
      const item =
        entry.kind === "fuel"
          ? describeFuelLog(/** @type {import("../../../types.js").FuelLog} */ (entry.log))
          : describeMaintenanceLog(
              /** @type {import("../../../types.js").MaintenanceLog} */ (entry.log)
            );

      return `
      <div class="flex items-start justify-between gap-2.5 py-3 sm:items-center sm:gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${item.badgeClass}">${item.kind}</span>
            <p class="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(item.title)}</p>
          </div>
          <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums break-words">${escapeHtml(
            formatDateID(entry.date)
          )} • ${formatNumber(entry.odometer, 0)} km • ${escapeHtml(item.subtitle)}</p>
        </div>
        <p class="shrink-0 text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">${escapeHtml(
          formatIDR(item.cost)
        )}</p>
      </div>
    `;
    })
    .join("");
}
