import { formatDateID } from "../../../utils/date.js";
import { escapeHtml, qs } from "../../../utils/dom.js";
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

/**
 * @param {import("../../../types.js").FuelLog[]} fuelLogs
 * @param {import("../../../types.js").MaintenanceLog[]} maintenanceLogs
 */
export function renderRecentActivity(fuelLogs, maintenanceLogs) {
  const container = qs("#recent-activity-list");
  if (!container) return;

  const combined = [
    ...fuelLogs.map((f) => ({
      kind: "BBM",
      badgeClass: "bg-sky-100 text-sky-700",
      logged_at: f.logged_at,
      odometer_km: Number(f.odometer_km),
      title: `${f.fuel_brand || "BBM"} • ${formatLiters(f.liters)}`,
      subtitle: f.station_name || (f.is_full_tank ? "Full tank" : "Isi parsial"),
      cost: Number(f.total_cost)
    })),
    ...maintenanceLogs.map((m) => ({
      kind: "Servis",
      badgeClass: "bg-amber-100 text-amber-700",
      logged_at: m.logged_at,
      odometer_km: Number(m.odometer_km),
      title: m.title,
      subtitle: MAINTENANCE_CATEGORIES[m.category] || m.category,
      cost: Number(m.total_cost)
    }))
  ]
    .sort((a, b) => {
      const d = String(b.logged_at).localeCompare(String(a.logged_at));
      if (d !== 0) return d;
      return b.odometer_km - a.odometer_km;
    })
    .slice(0, 6);

  if (!combined.length) {
    container.innerHTML = `<p class="py-4 text-sm text-slate-500">Belum ada catatan BBM atau servis untuk kendaraan ini.</p>`;
    return;
  }

  container.innerHTML = combined
    .map(
      (item) => `
      <div class="flex items-start justify-between gap-2.5 py-3 sm:items-center sm:gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${item.badgeClass}">${item.kind}</span>
            <p class="truncate text-sm font-semibold text-slate-800">${escapeHtml(item.title)}</p>
          </div>
          <p class="mt-0.5 text-xs text-slate-500 tabular-nums break-words">${escapeHtml(
            formatDateID(item.logged_at)
          )} • ${formatNumber(item.odometer_km, 0)} km • ${escapeHtml(item.subtitle)}</p>
        </div>
        <p class="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">${escapeHtml(
          formatIDR(item.cost)
        )}</p>
      </div>
    `
    )
    .join("");
}
