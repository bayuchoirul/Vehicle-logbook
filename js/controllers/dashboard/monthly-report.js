import { formatDateID } from "../../utils/date.js";
import {
  escapeHtml,
  qs,
  showToast,
  triggerTextFileDownload
} from "../../utils/dom.js";
import {
  buildMonthlyReportCsv,
  formatIDR,
  formatLiters,
  formatMonthlyReportText,
  formatNumber,
  summarizeMonthlyReport
} from "../../utils/metrics.js";

/**
 * @param {import("../../types.js").Vehicle | null} vehicle
 * @returns {string}
 */
function slugifyVehicleName(vehicle) {
  return String(vehicle?.name || "kendaraan")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
}

/**
 * Binds the month picker, copy-to-clipboard, and CSV export controls of the monthly report card.
 *
 * @param {{
 *   getVehicle: () => import("../../types.js").Vehicle | null,
 *   getFuelLogs: () => import("../../types.js").FuelLog[],
 *   getMaintenanceLogs: () => import("../../types.js").MaintenanceLog[],
 *   getSelectedMonth: () => string,
 *   onMonthChange: (monthKey: string) => void
 * }} ctx
 */
export function registerMonthlyReportControls({
  getVehicle,
  getFuelLogs,
  getMaintenanceLogs,
  getSelectedMonth,
  onMonthChange
}) {
  const picker = /** @type {HTMLInputElement | null} */ (qs("#report-month-picker"));
  picker?.addEventListener("change", () => {
    if (picker.value) {
      onMonthChange(picker.value);
    }
  });

  qs("#btn-copy-monthly-report")?.addEventListener("click", async () => {
    const vehicle = getVehicle();
    const report = summarizeMonthlyReport(
      vehicle,
      getFuelLogs(),
      getMaintenanceLogs(),
      getSelectedMonth()
    );
    const text = formatMonthlyReportText(vehicle, report);
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Laporan ${report.monthLabel} disalin ke clipboard.`, "success");
    } catch {
      showToast("Gagal menyalin otomatis. Izinkan akses clipboard browser.", "error");
    }
  });

  qs("#btn-export-monthly-csv")?.addEventListener("click", () => {
    const vehicle = getVehicle();
    const report = summarizeMonthlyReport(
      vehicle,
      getFuelLogs(),
      getMaintenanceLogs(),
      getSelectedMonth()
    );
    const csvContent = buildMonthlyReportCsv(report);
    const slug = slugifyVehicleName(vehicle);
    triggerTextFileDownload(
      `laporan-${slug}-${report.monthKey}.csv`,
      csvContent,
      "text/csv;charset=utf-8;"
    );
    showToast(`CSV laporan ${report.monthLabel} diunduh.`, "success");
  });
}

/**
 * Renders the 1-month fuel & maintenance report summary and detail lists.
 *
 * @param {{
 *   vehicle: import("../../types.js").Vehicle | null,
 *   fuelLogs: import("../../types.js").FuelLog[],
 *   maintenanceLogs: import("../../types.js").MaintenanceLog[],
 *   selectedMonth: string
 * }} params
 */
export function renderMonthlyReport({ vehicle, fuelLogs, maintenanceLogs, selectedMonth }) {
  const bodyEl = qs("#monthly-report-body");
  if (!bodyEl) return;

  const picker = /** @type {HTMLInputElement | null} */ (qs("#report-month-picker"));
  if (picker && selectedMonth && picker.value !== selectedMonth) {
    picker.value = selectedMonth;
  }

  const report = summarizeMonthlyReport(vehicle, fuelLogs, maintenanceLogs, selectedMonth);

  const odoText =
    report.startOdometer !== null && report.endOdometer !== null
      ? `${formatNumber(report.startOdometer, 0)} → ${formatNumber(report.endOdometer, 0)} km`
      : "Belum ada log bulan ini";

  const fuelAvgKmplText =
    report.fuel.avgKmPerLiter !== null
      ? `${formatNumber(report.fuel.avgKmPerLiter, 2)} km/L`
      : "— km/L";
  const fuelPerKmText =
    report.fuel.costPerKm !== null ? `${formatIDR(report.fuel.costPerKm)}/km` : "—/km";
  const maintPerKmText =
    report.maintenance.costPerKm !== null
      ? `${formatIDR(report.maintenance.costPerKm)}/km`
      : "—/km";
  const totalPerKmText =
    report.totalCostPerKm !== null ? `${formatIDR(report.totalCostPerKm)}/km` : "—/km";

  const fuelListHtml = report.fuel.logs.length
    ? report.fuel.logs
        .map(
          (f) => `
          <div class="flex items-center justify-between gap-2 py-2 text-xs">
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(
                f.fuel_brand || "BBM"
              )} • ${formatLiters(f.liters)}</p>
              <p class="text-slate-500 dark:text-slate-400 tabular-nums">${escapeHtml(
                formatDateID(f.logged_at)
              )} • ${formatNumber(f.odometer_km, 0)} km${
                f.station_name ? ` • ${escapeHtml(f.station_name)}` : ""
              }</p>
            </div>
            <span class="shrink-0 font-bold text-slate-900 dark:text-slate-100 tabular-nums">${escapeHtml(
              formatIDR(f.total_cost)
            )}</span>
          </div>
        `
        )
        .join("")
    : `<p class="py-2 text-xs text-slate-500 dark:text-slate-400">Tidak ada pengisian BBM pada ${escapeHtml(
        report.monthLabel
      )}.</p>`;

  const maintListHtml = report.maintenance.logs.length
    ? report.maintenance.logs
        .map(
          (m) => `
          <div class="flex items-center justify-between gap-2 py-2 text-xs">
            <div class="min-w-0 flex-1">
              <p class="font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(m.title)}</p>
              <p class="text-slate-500 dark:text-slate-400 tabular-nums">${escapeHtml(
                formatDateID(m.logged_at)
              )} • ${formatNumber(m.odometer_km, 0)} km${
                m.workshop_name ? ` • ${escapeHtml(m.workshop_name)}` : ""
              }</p>
            </div>
            <span class="shrink-0 font-bold text-slate-900 dark:text-slate-100 tabular-nums">${escapeHtml(
              formatIDR(m.total_cost)
            )}</span>
          </div>
        `
        )
        .join("")
    : `<p class="py-2 text-xs text-slate-500 dark:text-slate-400">Tidak ada catatan servis pada ${escapeHtml(
        report.monthLabel
      )}.</p>`;

  bodyEl.innerHTML = `
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
        <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Jarak Tempuh (${escapeHtml(report.monthLabel)})</p>
        <p class="mt-1 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">${formatNumber(
          report.distanceKm,
          0
        )} km</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">${escapeHtml(odoText)}</p>
      </div>
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
        <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Penggunaan BBM (${report.fuel.fillCount}x)</p>
        <p class="mt-1 text-base font-bold text-sky-700 tabular-nums">${escapeHtml(
          formatIDR(report.fuel.totalCost)
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">${formatLiters(
          report.fuel.totalLiters
        )} • ${escapeHtml(fuelAvgKmplText)} • ${escapeHtml(fuelPerKmText)}</p>
      </div>
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
        <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Biaya Servis (${report.maintenance.serviceCount}x)</p>
        <p class="mt-1 text-base font-bold text-amber-700 tabular-nums">${escapeHtml(
          formatIDR(report.maintenance.totalCost)
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">${escapeHtml(maintPerKmText)}</p>
      </div>
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
        <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Total Biaya Bulan Ini</p>
        <p class="mt-1 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">${escapeHtml(
          formatIDR(report.totalCost)
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">Biaya jalan: ${escapeHtml(
          totalPerKmText
        )}</p>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
        <div class="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 class="text-xs font-bold uppercase tracking-wide text-sky-700">Rincian Pengisian BBM</h3>
          <span class="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">${formatLiters(
            report.fuel.totalLiters
          )}</span>
        </div>
        <div class="divide-y divide-slate-100 dark:divide-slate-800">${fuelListHtml}</div>
      </div>

      <div class="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
        <div class="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 class="text-xs font-bold uppercase tracking-wide text-amber-700">Rincian Servis &amp; Perawatan</h3>
          <span class="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">${
            report.maintenance.serviceCount
          } item</span>
        </div>
        <div class="divide-y divide-slate-100 dark:divide-slate-800">${maintListHtml}</div>
      </div>
    </div>
  `;
}
