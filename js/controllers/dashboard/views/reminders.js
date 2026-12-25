import { formatDateID, getLocalTodayIso } from "../../../utils/date.js";
import { escapeHtml, qs } from "../../../utils/dom.js";
import { statusBadge } from "../../../utils/ui-tokens.js";
import {
  formatIDR,
  formatNumber,
  summarizeTaxReminders
} from "../../../utils/metrics.js";
import {
  buildMaintenanceForecast,
  computeKmPerDay,
  computeObservationMonths,
  summarizeTco
} from "../../../utils/forecast.js";
import { renderOilReminderCard } from "../../shared/oil-reminder-view.js";

/**
 * Service, oil, tax reminder cards plus the maintenance forecast/TCO card.
 *
 * @module controllers/dashboard/views/reminders
 */

/**
 * @param {import("../../../types.js").RuleServiceReminder} row
 * @returns {boolean}
 */
function isEngineOilRule(row) {
  const name = String(row.categoryName || "").toLowerCase();
  return name.includes("oli mesin") || name.includes("engine oil");
}

/**
 * @param {import("../../../types.js").RuleServiceReminder} row
 * @returns {string}
 */
function formatServiceReminderStatus(row) {
  /** @type {string[]} */
  const parts = [];

  if (row.remainingKm !== null) {
    parts.push(
      row.remainingKm < 0
        ? `lewat ${formatNumber(Math.abs(row.remainingKm), 0)} km`
        : `sisa ${formatNumber(row.remainingKm, 0)} km`
    );
  }

  if (row.remainingDays !== null) {
    if (row.remainingDays < 0) {
      parts.push(`lewat ${formatNumber(Math.abs(row.remainingDays), 0)} hari`);
    } else if (row.remainingDays === 0) {
      parts.push("jatuh tempo hari ini");
    } else {
      parts.push(`sisa ${formatNumber(row.remainingDays, 0)} hari`);
    }
  }

  return parts.join(" • ") || "Perlu servis";
}

/**
 * Normalizes legacy KM-only reminders into the rule-row shape so the card keeps
 * working when the component rule catalog fails to load.
 *
 * @param {import("../../../types.js").ServiceReminderItem[]} reminders
 * @returns {import("../../../types.js").RuleServiceReminder[]}
 */
export function legacyServiceRows(reminders) {
  return reminders.map((item) => ({
    ruleId: `legacy-${item.category || item.title}`,
    categoryName: item.title,
    badgeLabel: "",
    vehicleType: "all",
    description: "",
    maxKm: 0,
    maxMonths: 0,
    hasServiceHistory: true,
    lastServiceDate: "",
    lastServiceOdo: 0,
    nextDueKm: item.nextDueKm,
    remainingKm: item.remainingKm,
    nextDueDate: "",
    remainingDays: null,
    peakWearPct: 0,
    status: item.overdue ? "overdue" : "due-soon",
    severityRank: item.overdue ? 0 : 1
  }));
}

/**
 * Renders the maintenance forecast and total cost of ownership card.
 *
 * @param {{
 *   vehicle: import("../../../types.js").Vehicle | null,
 *   fuelLogs: import("../../../types.js").FuelLog[],
 *   maintenanceLogs: import("../../../types.js").MaintenanceLog[],
 *   serviceRows: import("../../../types.js").RuleServiceReminder[],
 *   telemetry: import("../../../types.js").VehicleTelemetrySummary
 * }} params
 */
export function renderMaintenanceForecast({
  vehicle,
  fuelLogs,
  maintenanceLogs,
  serviceRows,
  telemetry
}) {
  const todayIso = getLocalTodayIso();
  const estimate = computeKmPerDay({ fuelLogs, maintenanceLogs, vehicle, todayIso });
  const forecast = buildMaintenanceForecast({
    rows: serviceRows,
    kmPerDay: estimate.kmPerDay,
    todayIso
  });
  const tco = summarizeTco({
    telemetry,
    monthsObserved: computeObservationMonths({ fuelLogs, maintenanceLogs, todayIso })
  });

  const rateBadge = qs("#forecast-rate-badge");
  if (rateBadge) {
    rateBadge.textContent =
      estimate.kmPerDay !== null
        ? `${formatNumber(estimate.kmPerDay, 1)} km/hari`
        : "Butuh data odometer";
    rateBadge.classList.toggle("bg-sky-100", estimate.kmPerDay !== null);
    rateBadge.classList.toggle("text-sky-800", estimate.kmPerDay !== null);
  }

  const subtitle = qs("#forecast-subtitle");
  if (subtitle) {
    subtitle.textContent =
      estimate.kmPerDay !== null
        ? `Basis ${formatNumber(estimate.kmPerDay, 1)} km/hari dari ${estimate.samplePoints} catatan (${estimate.confidence === "high" ? "akurasi tinggi" : estimate.confidence === "medium" ? "akurasi sedang" : "akurasi rendah"})`
        : "Catat minimal 2x odometer agar tanggal prediksi bisa dihitung";
  }

  renderTopWearTile(serviceRows);

  const tcoContainer = qs("#tco-summary");
  if (tcoContainer) {
    /** @type {{ label: string, value: string, hint: string }[]} */
    const tiles = [
      {
        label: "Total Biaya",
        value: formatIDR(tco.totalCost),
        hint: `${formatNumber(tco.monthsObserved, 1)} bulan tercatat`
      },
      {
        label: "TCO per km",
        value: tco.costPerKm !== null ? `${formatIDR(tco.costPerKm)}/km` : "—",
        hint: "BBM + servis"
      },
      {
        label: "Rata-rata / bulan",
        value: tco.monthlyCost !== null ? formatIDR(tco.monthlyCost) : "—",
        hint: `BBM ${formatNumber(tco.fuelSharePct, 0)}% • Servis ${formatNumber(tco.maintSharePct, 0)}%`
      },
      {
        label: "Proyeksi / tahun",
        value: tco.yearlyProjection !== null ? formatIDR(tco.yearlyProjection) : "—",
        hint: "Estimasi jika pola tetap"
      }
    ];

    tcoContainer.innerHTML = tiles
      .map(
        (tile) => `
        <div class="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
          <p class="text-[11px] font-medium text-slate-500 dark:text-slate-400">${escapeHtml(tile.label)}</p>
          <p class="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums break-words">${escapeHtml(
            tile.value
          )}</p>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 break-words">${escapeHtml(tile.hint)}</p>
        </div>
      `
      )
      .join("");
  }

  const list = qs("#maintenance-forecast-list");
  if (!list) return;

  if (!forecast.length) {
    list.innerHTML = `<p class="text-sm text-slate-500 dark:text-slate-400">Belum ada komponen dengan sisa jarak yang bisa diprediksi.</p>`;
    return;
  }

  list.innerHTML = forecast
    .slice(0, 6)
    .map((row) => {
      const statusText =
        row.daysUntilPredicted === null
          ? "Butuh data"
          : row.daysUntilPredicted <= 0
            ? "Perkiraan sudah lewat"
            : `${formatNumber(row.daysUntilPredicted, 0)} hari lagi`;

      const tone =
        row.status === "overdue" ? "overdue" : row.status === "due-soon" ? "due-soon" : "scheduled";

      return `
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5 sm:flex-nowrap sm:gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 break-words">${escapeHtml(
              row.categoryName
            )}</p>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">Sisa ${formatNumber(
              row.remainingKm ?? 0,
              0
            )} km • Perkiraan ${row.predictedDate ? formatDateID(row.predictedDate) : "—"}</p>
          </div>
          ${statusBadge(tone, statusText, "px-2 py-0.5 text-[11px]")}
        </div>
      `;
    })
    .join("");
}

/**
 * Renders the "highest wear" KPI tile from the rule rows.
 *
 * The dashboard highlights one component instead of repeating the whole list:
 * the row with the largest `peakWearPct`, which is the component closest to its
 * service limit. Rows without a wear figure are ignored so an unmeasured
 * component never wins by default.
 *
 * @param {import("../../../types.js").RuleServiceReminder[]} serviceRows
 * @returns {void}
 */
function renderTopWearTile(serviceRows) {
  const valueEl = qs("#kpi-top-wear");
  const metaEl = qs("#kpi-top-wear-meta");
  if (!valueEl && !metaEl) return;

  const ranked = (serviceRows || [])
    .filter((row) => Number.isFinite(Number(row.peakWearPct)))
    .sort((a, b) => Number(b.peakWearPct) - Number(a.peakWearPct));

  const top = ranked[0];
  if (!top) {
    if (valueEl) valueEl.textContent = "—";
    if (metaEl) metaEl.textContent = "Belum ada data komponen";
    return;
  }

  const wear = Math.max(0, Math.round(Number(top.peakWearPct)));
  if (valueEl) valueEl.textContent = `${wear}% aus`;

  if (metaEl) {
    const remaining =
      top.remainingKm !== null && Number.isFinite(Number(top.remainingKm))
        ? `${formatNumber(Number(top.remainingKm), 0)} km lagi`
        : "sisa jarak belum diketahui";
    metaEl.textContent = `${top.categoryName} • ${remaining}`;
  }
}

/**
 * Renders service & tax reminders.
 *
 * @param {import("../../../types.js").Vehicle | null} vehicle
 * @param {import("../../../types.js").MaintenanceLog[]} maintenanceLogs
 * @param {import("../../../types.js").RuleServiceReminder[]} serviceRows
 * @param {boolean} isAdmin
 */
export function renderServiceReminders(vehicle, maintenanceLogs, serviceRows, isAdmin) {
  const container = qs("#service-reminders-list");
  if (!container) return;

  const todayIso = getLocalTodayIso();
  const taxItems = summarizeTaxReminders(vehicle, todayIso, maintenanceLogs);
  const oilHtml = renderOilReminderCard(vehicle, maintenanceLogs, todayIso);

  // The oil card above already owns the engine-oil schedule, so its rule row is
  // dropped here to avoid showing the same component twice.
  const attentionRows = (serviceRows || []).filter(
    (row) => (row.status === "overdue" || row.status === "due-soon") && !isEngineOilRule(row)
  );

  if (!taxItems.length && !attentionRows.length && !oilHtml) {
    container.innerHTML = `<p class="text-sm text-slate-500 dark:text-slate-400">Semua jadwal servis &amp; pajak berada dalam batas aman.</p>`;
    return;
  }

  const taxHtml = taxItems
    .map((item) => {
      const tone = item.overdue
        ? "overdue"
        : item.urgent
          ? "due-soon"
          : item.paid
            ? "scheduled"
            : "info";

      const statusText = item.overdue
        ? `Terlambat ${Math.abs(item.daysRemaining)} hari`
        : item.daysRemaining === 0
          ? "Jatuh tempo hari ini"
          : item.paid
            ? "Sudah Dibayar"
            : `${item.daysRemaining} hari lagi`;

      const actionBtnHtml =
        isAdmin && item.canPay
          ? `<button
              type="button"
              data-pay-tax="${escapeHtml(item.kind)}"
              class="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 transition"
            >
              Sudah Bayar
            </button>`
          : "";

      return `
        <div class="flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 break-words">${escapeHtml(item.label)}</p>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">Jatuh tempo: ${escapeHtml(
              formatDateID(item.dueDate)
            )}</p>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
            ${statusBadge(tone, statusText, "px-2 py-0.5 text-[11px]")}
            ${actionBtnHtml}
          </div>
        </div>
      `;
    })
    .join("");

  const serviceHtml = attentionRows
    .map((row) => {
      /** @type {string[]} */
      const dueParts = [];
      if (row.nextDueKm !== null) dueParts.push(`${formatNumber(row.nextDueKm, 0)} km`);
      if (row.nextDueDate) dueParts.push(formatDateID(row.nextDueDate));

      return `
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5 sm:flex-nowrap sm:gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 break-words">${escapeHtml(
              row.categoryName
            )}</p>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">Target servis: ${escapeHtml(
              dueParts.join(" • ") || "—"
            )}</p>
          </div>
          ${statusBadge(row.status, formatServiceReminderStatus(row), "px-2 py-0.5 text-[11px]")}
        </div>
      `;
    })
    .join("");

  container.innerHTML = oilHtml + taxHtml + serviceHtml;
}
