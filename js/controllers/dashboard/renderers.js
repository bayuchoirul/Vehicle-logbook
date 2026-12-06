import {
  BADGE_LABELS_ID,
  filterRulesByVehicleType,
  getVehicleMotorType,
  mapRuleToCategoryKey
} from "../../utils/component-rules.js";
import { addMonthsToIsoDate, formatDateID, getLocalTodayIso } from "../../utils/date.js";
import { escapeHtml, qs } from "../../utils/dom.js";
import {
  buildOilReminderMessage,
  buildOilReminderWhatsAppUrl,
  resolveOilChangeReminder
} from "../../utils/oil-reminder.js";
import {
  DEFAULT_SERVICE_INTERVALS_KM,
  MAINTENANCE_CATEGORIES,
  formatIDR,
  formatLiters,
  formatNumber,
  parseNumericInput,
  summarizeFuelBrandBreakdown,
  summarizeMonthlySpend,
  summarizeServiceReminders,
  summarizeTaxReminders,
  summarizeVehicleTelemetry
} from "../../utils/metrics.js";
import {
  renderComponentBadgeFilter,
  renderComponentRulesSection
} from "./component-rules-view.js";

export { renderComponentBadgeFilter, renderComponentRulesSection };

const IDLE_DAYS_NOTICE_THRESHOLD = 14;

/**
 * Renders grouped fuel product <option> elements inside a <select>.
 *
 * @param {HTMLSelectElement | null} selectEl
 * @param {import("../../types.js").FuelPriceOption[]} fuelPrices
 * @param {string} [selectedProductName]
 */
export function renderFuelSelectOptions(selectEl, fuelPrices, selectedProductName) {
  if (!selectEl) return;

  if (!fuelPrices.length) {
    selectEl.innerHTML = `<option value="Pertamax">Pertamax</option>`;
    return;
  }

  /** @type {Map<string, import("../../types.js").FuelPriceOption[]>} */
  const grouped = new Map();
  for (const item of fuelPrices) {
    const list = grouped.get(item.brand) || [];
    list.push(item);
    grouped.set(item.brand, list);
  }

  const targetLower = String(selectedProductName || "").trim().toLowerCase();
  let hasSelection = false;

  selectEl.innerHTML = [...grouped.entries()]
    .map(([brand, items]) => {
      const optionsHtml = items
        .map((item) => {
          const isSelected = !hasSelection && item.product_name.toLowerCase() === targetLower;
          if (isSelected) hasSelection = true;
          const specTag = item.spec_label ? ` (${item.spec_label})` : "";
          return `<option value="${escapeHtml(item.product_name)}" data-price="${
            item.price_per_liter
          }" ${isSelected ? "selected" : ""}>${escapeHtml(item.product_name)}${escapeHtml(
            specTag
          )}</option>`;
        })
        .join("");
      return `<optgroup label="${escapeHtml(brand)}">${optionsHtml}</optgroup>`;
    })
    .join("");
}

/**
 * Populates the maintenance modal category dropdown using rules matching the active vehicle type.
 *
 * @param {import("../../types.js").VehicleComponentRule[]} applicableRules
 * @param {string} [preselectedRuleId]
 */
export function renderMaintCategoryOptions(applicableRules, preselectedRuleId) {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#maint-category"));
  if (!select) return;

  if (!applicableRules.length) {
    select.innerHTML = Object.entries(MAINTENANCE_CATEGORIES)
      .map(([val, label]) => `<option value="${escapeHtml(val)}">${escapeHtml(label)}</option>`)
      .join("");
    return;
  }

  /** @type {Map<string, import("../../types.js").VehicleComponentRule[]>} */
  const byBadge = new Map();
  for (const rule of applicableRules) {
    const list = byBadge.get(rule.badge_label) || [];
    list.push(rule);
    byBadge.set(rule.badge_label, list);
  }

  select.innerHTML = [...byBadge.entries()]
    .map(([badge, rules]) => {
      const groupLabel = BADGE_LABELS_ID[badge] || badge;
      const optionsHtml = rules
        .map((r) => {
          const catKey = mapRuleToCategoryKey(r.badge_label, r.category_name);
          const maxKm = Number(r.default_max_km ?? r.interval_km ?? 0);
          const interval = maxKm > 0 ? maxKm : DEFAULT_SERVICE_INTERVALS_KM[catKey] ?? "";
          const months = Number(r.default_max_months ?? r.interval_months ?? 0);
          const isSelected = preselectedRuleId && r.id === preselectedRuleId ? "selected" : "";
          return `<option value="${escapeHtml(catKey)}" data-rule-id="${escapeHtml(
            r.id
          )}" data-rule-name="${escapeHtml(r.category_name)}" data-interval="${escapeHtml(
            String(interval)
          )}" data-months="${escapeHtml(String(months || ""))}" ${isSelected}>${escapeHtml(
            r.category_name
          )}</option>`;
        })
        .join("");
      return `<optgroup label="${escapeHtml(groupLabel)}">${optionsHtml}</optgroup>`;
    })
    .join("");
}

/**
 * Updates the maintenance modal next-due suggestion banner.
 */
export function updateMaintIntervalHint() {
  const categorySelect = /** @type {HTMLSelectElement | null} */ (qs("#maint-category"));
  const odoInput = /** @type {HTMLInputElement | null} */ (qs("#maint-odometer"));
  const dateInput = /** @type {HTMLInputElement | null} */ (qs("#maint-date"));
  const hintBox = /** @type {HTMLElement | null} */ (qs("#maint-interval-hint"));
  const labelEl = qs("#maint-interval-label");
  if (!categorySelect || !hintBox || !labelEl) return;

  const chosenOption = categorySelect.options[categorySelect.selectedIndex];
  const ruleInterval = Number(chosenOption?.dataset?.interval || 0);
  const ruleMonths = Number(chosenOption?.dataset?.months || 0);
  const interval =
    ruleInterval > 0 ? ruleInterval : DEFAULT_SERVICE_INTERVALS_KM[categorySelect.value];
  const baseOdo = parseNumericInput(odoInput?.value, 0);
  const baseDate = String(dateInput?.value || getLocalTodayIso());

  if ((!interval && !ruleMonths) || !Number.isFinite(baseOdo) || baseOdo < 0) {
    hintBox.classList.add("hidden");
    hintBox.classList.remove("flex");
    return;
  }

  /** @type {string[]} */
  const parts = [];
  if (interval > 0) {
    const targetKm = Math.round(baseOdo + interval);
    parts.push(`+${formatNumber(interval, 0)} km (Target: ${formatNumber(targetKm, 0)} km)`);
    hintBox.dataset.suggestedKm = String(targetKm);
  } else {
    delete hintBox.dataset.suggestedKm;
  }

  if (ruleMonths > 0) {
    const nextDate = addMonthsToIsoDate(baseDate, ruleMonths);
    parts.push(`${ruleMonths} bln (${formatDateID(nextDate)})`);
  }

  labelEl.textContent = `Saran: ${parts.join(" atau ")}`;
  hintBox.classList.remove("hidden");
  hintBox.classList.add("flex");
}

/**
 * Renders the Operational Cost Breakdown card (BBM Rp/km vs Servis Rp/km vs Total Rp/km).
 *
 * @param {import("../../types.js").VehicleTelemetrySummary} telemetry
 */
export function renderOperationalCostBreakdown(telemetry) {
  const container = qs("#operational-cost-breakdown");
  if (!container) return;

  const rhythmBadge = qs("#operational-cost-rhythm-badge");
  if (rhythmBadge) {
    /** @type {string[]} */
    const badges = [];
    if (telemetry.avgKmPerMonth !== null) {
      badges.push(`~${formatNumber(telemetry.avgKmPerMonth, 0)} km/bln`);
    }
    if (telemetry.avgKmPerFill !== null) {
      badges.push(`~${formatNumber(telemetry.avgKmPerFill, 0)} km/isi`);
    }
    rhythmBadge.textContent = badges.length ? badges.join(" • ") : "Menunggu data jarak";
  }

  const hasSpend = telemetry.totalSpend > 0;
  const fuelPctRounded = Math.round(telemetry.fuelSharePct);
  const maintPctRounded = hasSpend ? Math.max(0, 100 - fuelPctRounded) : 0;

  const fuelPerKmDisplay =
    telemetry.fuelCostPerKm !== null ? `${formatIDR(telemetry.fuelCostPerKm)} / km` : "—";
  const maintPerKmDisplay =
    telemetry.maintCostPerKm !== null ? `${formatIDR(telemetry.maintCostPerKm)} / km` : "—";
  const totalPerKmDisplay =
    telemetry.totalCostPerKm !== null ? `${formatIDR(telemetry.totalCostPerKm)} / km` : "—";

  const barHtml = hasSpend
    ? `
      <div class="space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span class="text-sky-700 tabular-nums">BBM ${fuelPctRounded}% (${escapeHtml(
            formatIDR(telemetry.totalFuelCost)
          )})</span>
          <span class="text-amber-700 tabular-nums">Servis ${maintPctRounded}% (${escapeHtml(
            formatIDR(telemetry.totalMaintenanceCost)
          )})</span>
        </div>
        <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div class="bg-sky-500 transition-all" style="width: ${fuelPctRounded}%" title="Proporsi BBM: ${fuelPctRounded}%"></div>
          <div class="bg-amber-500 transition-all" style="width: ${maintPctRounded}%" title="Proporsi Servis: ${maintPctRounded}%"></div>
        </div>
      </div>
    `
    : `<p class="text-xs text-slate-500">Belum ada pengeluaran BBM atau servis yang tercatat.</p>`;

  const metricCards = [
    {
      label: "BBM per km",
      value: fuelPerKmDisplay,
      valueCls: "text-sky-700",
      sub: `${fuelPctRounded}% dari total biaya`
    },
    {
      label: "Servis per km",
      value: maintPerKmDisplay,
      valueCls: "text-amber-700",
      sub: `${maintPctRounded}% dari total biaya`
    },
    {
      label: "Total Biaya Jalan",
      value: totalPerKmDisplay,
      valueCls: "text-slate-900",
      sub: `Jarak ${formatNumber(telemetry.trackedDistance, 0)} km`
    }
  ];

  const cardsHtml = metricCards
    .map(
      (card) => `
      <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <p class="text-xs font-medium text-slate-500">${card.label}</p>
        <p class="mt-1 text-base font-bold ${card.valueCls} tabular-nums">${escapeHtml(
          card.value
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums">${escapeHtml(card.sub)}</p>
      </div>
    `
    )
    .join("");

  container.innerHTML = `
    ${barHtml}
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">${cardsHtml}</div>
  `;
}

/**
 * Renders the monthly engine oil reminder with its H-3 schedule and a
 * WhatsApp share link.
 *
 * @param {import("../../types.js").Vehicle | null} vehicle
 * @param {import("../../types.js").MaintenanceLog[]} maintenanceLogs
 * @param {string} todayIso
 * @returns {string}
 */
function renderOilReminderItem(vehicle, maintenanceLogs, todayIso) {
  if (!vehicle) return "";

  const reminder = resolveOilChangeReminder({ vehicle, maintenanceLogs, todayIso });

  if (!reminder.hasHistory) {
    return `
      <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-3.5 py-2.5">
        <p class="text-sm font-semibold text-slate-800">Ganti Oli Mesin (Bulanan)</p>
        <p class="mt-0.5 text-xs text-slate-500">
          Belum ada catatan ganti oli. Catat servis oli pertama untuk memulai jadwal bulanan otomatis.
        </p>
      </div>
    `;
  }

  const badgeClass =
    reminder.status === "overdue"
      ? "bg-rose-100 text-rose-700"
      : reminder.status === "due-today" || reminder.status === "due-soon"
        ? "bg-amber-100 text-amber-800"
        : "bg-emerald-100 text-emerald-700";

  const statusText =
    reminder.status === "overdue"
      ? `Terlambat ${Math.abs(reminder.daysUntilDue)} hari`
      : reminder.status === "due-today"
        ? "Jatuh tempo hari ini"
        : reminder.status === "due-soon"
          ? `H-${reminder.daysUntilDue}`
          : `${reminder.daysUntilDue} hari lagi`;

  const message = buildOilReminderMessage({ vehicle, reminder, todayIso });
  const waUrl = buildOilReminderWhatsAppUrl(vehicle.whatsapp_number, message);

  return `
    <div class="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold text-slate-800 break-words">Ganti Oli Mesin (Bulanan)</p>
        <p class="text-xs text-slate-500">
          Oli terakhir: ${escapeHtml(formatDateID(reminder.lastChangeDate))} • Jatuh tempo:
          ${escapeHtml(formatDateID(reminder.dueDate))}
        </p>
        <p class="text-[11px] text-slate-500">
          Pengingat H-${reminder.leadDays}: ${escapeHtml(formatDateID(reminder.reminderDate))}
        </p>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
        <span class="rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${badgeClass}">
          ${escapeHtml(statusText)}
        </span>
        <a
          href="${escapeHtml(waUrl)}"
          target="_blank"
          rel="noopener noreferrer"
          class="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 transition"
        >
          Kirim WhatsApp
        </a>
      </div>
    </div>
  `;
}

/**
 * Renders service & tax reminders.
 *
 * @param {import("../../types.js").Vehicle | null} vehicle
 * @param {import("../../types.js").MaintenanceLog[]} maintenanceLogs
 * @param {import("../../types.js").ServiceReminderItem[]} reminders
 * @param {boolean} isAdmin
 */
export function renderServiceReminders(vehicle, maintenanceLogs, reminders, isAdmin) {
  const container = qs("#service-reminders-list");
  if (!container) return;

  const todayIso = getLocalTodayIso();
  const taxItems = summarizeTaxReminders(vehicle, todayIso, maintenanceLogs);
  const oilHtml = renderOilReminderItem(vehicle, maintenanceLogs, todayIso);

  if (!taxItems.length && !reminders.length && !oilHtml) {
    container.innerHTML = `<p class="text-sm text-slate-500">Semua jadwal servis &amp; pajak berada dalam batas aman.</p>`;
    return;
  }

  const taxHtml = taxItems
    .map((item) => {
      const badgeClass = item.overdue
        ? "bg-rose-100 text-rose-700"
        : item.urgent
          ? "bg-amber-100 text-amber-800"
          : item.paid
            ? "bg-emerald-100 text-emerald-700"
            : "bg-sky-100 text-sky-700";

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
        <div class="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 break-words">${escapeHtml(item.label)}</p>
            <p class="text-xs text-slate-500">Jatuh tempo: ${escapeHtml(formatDateID(item.dueDate))}</p>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
            <span class="rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${badgeClass}">
              ${escapeHtml(statusText)}
            </span>
            ${actionBtnHtml}
          </div>
        </div>
      `;
    })
    .join("");

  const serviceHtml = reminders
    .map((item) => {
      const badgeClass = item.overdue
        ? "bg-rose-100 text-rose-700"
        : "bg-amber-100 text-amber-800";
      const statusText = item.overdue
        ? `Lewat ${formatNumber(Math.abs(item.remainingKm), 0)} km`
        : `Sisa ${formatNumber(item.remainingKm, 0)} km`;
      return `
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:flex-nowrap sm:gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 break-words">${escapeHtml(item.title)}</p>
            <p class="text-xs text-slate-500 tabular-nums">Target servis: ${formatNumber(
              item.nextDueKm,
              0
            )} km</p>
          </div>
          <span class="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${badgeClass}">
            ${escapeHtml(statusText)}
          </span>
        </div>
      `;
    })
    .join("");

  container.innerHTML = oilHtml + taxHtml + serviceHtml;
}

/**
 * @param {import("../../types.js").MonthlySpendBucket[]} buckets
 */
export function renderMonthlyChart(buckets) {
  const container = qs("#monthly-spend-chart");
  if (!container) return;

  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);

  container.innerHTML = buckets
    .map((b) => {
      const fuelPct = Math.round((b.fuel / maxTotal) * 100);
      const maintPct = Math.round((b.maintenance / maxTotal) * 100);
      return `
        <div class="min-w-0 space-y-1">
          <div class="flex flex-col gap-0.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-2">
            <span class="shrink-0 font-semibold text-slate-700">${escapeHtml(b.label)}</span>
            <span class="font-semibold text-slate-800 tabular-nums break-words">
              <span class="text-sky-700">BBM ${escapeHtml(formatIDR(b.fuel))}</span> •
              <span class="text-amber-700">Servis ${escapeHtml(formatIDR(b.maintenance))}</span>
            </span>
          </div>
          <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div class="bg-sky-500 transition-all" style="width: ${fuelPct}%" title="BBM: ${escapeHtml(
              formatIDR(b.fuel)
            )}"></div>
            <div class="bg-amber-500 transition-all" style="width: ${maintPct}%" title="Servis: ${escapeHtml(
              formatIDR(b.maintenance)
            )}"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {import("../../types.js").Vehicle | null} vehicle
 * @param {import("../../types.js").VehicleTelemetrySummary} telemetry
 */
export function renderEfficiencyTrend(vehicle, telemetry) {
  const container = qs("#efficiency-trend-chart");
  const rangeBadge = qs("#kpi-tank-range");
  const tankCap = Number(vehicle?.tank_capacity_liters ?? 3.7);

  if (rangeBadge) {
    if (telemetry.avgKmPerLiter !== null && tankCap > 0) {
      const estRange = Math.round(telemetry.avgKmPerLiter * tankCap);
      rangeBadge.textContent = `1 Tangki (${formatLiters(tankCap)}): ~${formatNumber(estRange, 0)} km`;
    } else {
      rangeBadge.textContent = "Estimasi tangki: — km";
    }
  }

  if (!container) return;

  const recentPoints = telemetry.efficiencySeries.slice(-8);
  if (!recentPoints.length) {
    container.innerHTML = `<p class="text-sm text-slate-500">Catat minimal 2 kali pengisian <strong>Full Tank</strong> untuk melihat grafik tren km/L.</p>`;
    return;
  }

  const maxKmpl = Math.max(...recentPoints.map((p) => p.km_per_liter), 1);
  const bestKmpl = Math.max(...recentPoints.map((p) => p.km_per_liter));

  container.innerHTML = recentPoints
    .map((pt) => {
      const pct = Math.max(8, Math.round((pt.km_per_liter / maxKmpl) * 100));
      const isBest = pt.km_per_liter === bestKmpl && recentPoints.length > 1;
      const barColor = isBest ? "bg-emerald-500" : "bg-sky-500";
      return `
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
            <span class="min-w-0 text-slate-600 tabular-nums">
              ${escapeHtml(formatDateID(pt.logged_at))}
              <span class="text-slate-400">(${formatNumber(pt.distance_km, 0)} km / ${formatLiters(
                pt.liters_used
              )})</span>
            </span>
            <span class="shrink-0 font-bold tabular-nums ${
              isBest ? "text-emerald-700" : "text-slate-900"
            }">
              ${formatNumber(pt.km_per_liter, 2)} km/L
            </span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div class="${barColor} h-full rounded-full transition-all" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {import("../../types.js").FuelLog[]} fuelLogs
 */
export function renderFuelBrandBreakdown(fuelLogs) {
  const container = qs("#fuel-brand-breakdown");
  if (!container) return;

  const rows = summarizeFuelBrandBreakdown(fuelLogs);
  if (!rows.length) {
    container.innerHTML = `<p class="text-sm text-slate-500">Belum ada data pengisian BBM.</p>`;
    return;
  }

  container.innerHTML = rows
    .map(
      (row) => `
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:flex-nowrap sm:gap-3">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-slate-900 break-words">${escapeHtml(row.brand)}</p>
          <p class="text-xs text-slate-500 tabular-nums break-words">
            ${row.fillCount}x isi • ${formatLiters(row.totalLiters)} • Rata-rata ${escapeHtml(
              formatIDR(row.avgPricePerLiter)
            )}/L
          </p>
        </div>
        <p class="shrink-0 text-sm font-bold text-slate-900 tabular-nums">${escapeHtml(
          formatIDR(row.totalCost)
        )}</p>
      </div>
    `
    )
    .join("");
}

/**
 * @param {import("../../types.js").FuelLog[]} fuelLogs
 * @param {import("../../types.js").MaintenanceLog[]} maintenanceLogs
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

/**
 * Renders the top KPI cards and all analytics sections.
 *
 * @param {{
 *   vehicle: import("../../types.js").Vehicle | null,
 *   fuelLogs: import("../../types.js").FuelLog[],
 *   maintenanceLogs: import("../../types.js").MaintenanceLog[],
 *   componentRules: import("../../types.js").VehicleComponentRule[],
 *   isAdmin: boolean,
 *   selectedVehicleTypeFilter: string,
 *   selectedBadgeFilter: string
 * }} params
 * @returns {{ telemetry: import("../../types.js").VehicleTelemetrySummary, selectedBadgeFilter: string }}
 */
export function renderDashboardView({
  vehicle,
  fuelLogs,
  maintenanceLogs,
  componentRules,
  isAdmin,
  selectedVehicleTypeFilter,
  selectedBadgeFilter
}) {
  const telemetry = summarizeVehicleTelemetry(
    vehicle,
    fuelLogs,
    maintenanceLogs,
    getLocalTodayIso()
  );

  const elOdo = qs("#kpi-odometer");
  const elDist = qs("#kpi-distance");
  const elAvgKmpl = qs("#kpi-avg-kmpl");
  const elLastKmpl = qs("#kpi-last-kmpl");
  const elFuelTotal = qs("#kpi-fuel-total");
  const elFuelMeta = qs("#kpi-fuel-meta");
  const elMaintTotal = qs("#kpi-maint-total");
  const elMaintMeta = qs("#kpi-maint-meta");

  if (elOdo) elOdo.textContent = `${formatNumber(telemetry.currentOdometer, 0)} km`;

  if (elDist) {
    /** @type {string[]} */
    const rhythmParts = [`Jarak tercatat: ${formatNumber(telemetry.trackedDistance, 0)} km`];
    if (telemetry.avgKmPerMonth !== null) {
      rhythmParts.push(`~${formatNumber(telemetry.avgKmPerMonth, 0)} km/bln`);
    }
    if (telemetry.avgKmPerFill !== null) {
      rhythmParts.push(`~${formatNumber(telemetry.avgKmPerFill, 0)} km/isi`);
    }

    const idleBadgeHtml =
      telemetry.daysSinceLastLog !== null && telemetry.daysSinceLastLog >= IDLE_DAYS_NOTICE_THRESHOLD
        ? ` <span class="mt-1 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Diam ${formatNumber(
            telemetry.daysSinceLastLog,
            0
          )} hari</span>`
        : "";

    elDist.innerHTML = `<span class="tabular-nums">${escapeHtml(
      rhythmParts.join(" • ")
    )}</span>${idleBadgeHtml}`;
  }

  if (elAvgKmpl) {
    elAvgKmpl.textContent =
      telemetry.avgKmPerLiter !== null ? `${formatNumber(telemetry.avgKmPerLiter, 2)} km/L` : "— km/L";
  }
  if (elLastKmpl) {
    elLastKmpl.textContent =
      telemetry.lastKmPerLiter !== null
        ? `Terakhir: ${formatNumber(telemetry.lastKmPerLiter, 2)} km/L`
        : "Butuh min. 2x full tank";
  }

  if (elFuelTotal) elFuelTotal.textContent = formatIDR(telemetry.totalFuelCost);
  if (elFuelMeta) {
    const fuelPerKmText =
      telemetry.fuelCostPerKm !== null ? `${formatIDR(telemetry.fuelCostPerKm)} / km` : "Rp — / km";
    elFuelMeta.textContent = `${formatLiters(telemetry.totalFuelLiters)} • ${fuelPerKmText}`;
  }

  if (elMaintTotal) elMaintTotal.textContent = formatIDR(telemetry.totalMaintenanceCost);
  if (elMaintMeta) {
    const maintPerKmText =
      telemetry.maintCostPerKm !== null
        ? `${formatIDR(telemetry.maintCostPerKm)} / km`
        : "Rp — / km";
    const totalPerKmText =
      telemetry.totalCostPerKm !== null ? ` (${formatIDR(telemetry.totalCostPerKm)} / km)` : "";
    elMaintMeta.innerHTML = `<span class="tabular-nums">${escapeHtml(
      maintPerKmText
    )} • Total: <strong class="text-slate-900 tabular-nums">${escapeHtml(
      formatIDR(telemetry.totalSpend)
    )}</strong>${escapeHtml(totalPerKmText)}</span>`;
  }

  renderServiceReminders(
    vehicle,
    maintenanceLogs,
    summarizeServiceReminders(maintenanceLogs, telemetry.currentOdometer),
    isAdmin
  );
  renderMonthlyChart(summarizeMonthlySpend(fuelLogs, maintenanceLogs, 6));
  renderEfficiencyTrend(vehicle, telemetry);
  renderOperationalCostBreakdown(telemetry);
  renderFuelBrandBreakdown(fuelLogs);
  renderRecentActivity(fuelLogs, maintenanceLogs);

  const filterMode = isAdmin ? selectedVehicleTypeFilter : "AUTO";
  const profileRules = filterRulesByVehicleType(componentRules, vehicle, filterMode);
  const nextBadgeFilter = renderComponentBadgeFilter(profileRules, selectedBadgeFilter);

  renderComponentRulesSection({
    vehicle,
    fuelLogs,
    maintenanceLogs,
    componentRules,
    currentOdometer: telemetry.currentOdometer,
    isAdmin,
    selectedVehicleTypeFilter,
    selectedBadgeFilter: nextBadgeFilter
  });

  return { telemetry, selectedBadgeFilter: nextBadgeFilter };
}
