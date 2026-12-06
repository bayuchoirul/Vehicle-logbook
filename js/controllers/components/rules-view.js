import { VEHICLE_TYPE_BADGE } from "../../utils/component-rules.js";
import { formatDateID, formatDurationDaysID, getLocalTodayIso } from "../../utils/date.js";
import { escapeHtml } from "../../utils/dom.js";
import { formatNumber } from "../../utils/metrics.js";
import {
  buildOilReminderMessage,
  buildOilReminderWhatsAppUrl,
  resolveOilChangeReminder
} from "../../utils/oil-reminder.js";

/**
 * @param {import("../../types.js").RuleServiceReminder} row
 * @returns {{ badgeClass: string, statusText: string }}
 */
export function resolveReminderBadge(row) {
  if (row.status === "overdue") {
    const parts = [];
    if (row.remainingKm !== null && row.remainingKm < 0) {
      parts.push(`lewat ${formatNumber(Math.abs(row.remainingKm), 0)} km`);
    }
    if (row.remainingDays !== null && row.remainingDays < 0) {
      parts.push(`lewat ${formatDurationDaysID(Math.abs(row.remainingDays))}`);
    }
    return {
      badgeClass: "bg-rose-100 text-rose-700",
      statusText: parts.length ? `Terlambat • ${parts.join(" • ")}` : "Terlambat"
    };
  }

  if (row.status === "due-soon") {
    const parts = [];
    if (row.remainingKm !== null) {
      parts.push(`sisa ${formatNumber(row.remainingKm, 0)} km`);
    }
    if (row.remainingDays !== null) {
      parts.push(
        row.remainingDays === 0
          ? "jatuh tempo hari ini"
          : `sisa ${formatDurationDaysID(row.remainingDays)}`
      );
    }
    return {
      badgeClass: "bg-amber-100 text-amber-800",
      statusText: parts.length ? `Segera • ${parts.join(" • ")}` : "Segera servis"
    };
  }

  if (row.status === "scheduled") {
    const parts = [];
    if (row.remainingKm !== null) parts.push(`${formatNumber(row.remainingKm, 0)} km`);
    if (row.remainingDays !== null) parts.push(formatDurationDaysID(row.remainingDays));
    return {
      badgeClass: "bg-emerald-100 text-emerald-700",
      statusText: parts.length ? `Aman • ${parts.join(" • ")}` : "Aman"
    };
  }

  return {
    badgeClass: "bg-slate-200/80 text-slate-700",
    statusText: "Belum ada riwayat"
  };
}

/**
 * @param {import("../../types.js").RuleServiceReminder} row
 * @returns {string}
 */
export function renderReminderRow(row) {
  const { badgeClass, statusText } = resolveReminderBadge(row);
  const typeInfo = VEHICLE_TYPE_BADGE[row.vehicleType] || VEHICLE_TYPE_BADGE.all;

  const scheduleParts = [];
  if (row.nextDueKm !== null) {
    scheduleParts.push(`Target ${formatNumber(row.nextDueKm, 0)} km`);
  }
  if (row.nextDueDate) {
    scheduleParts.push(`Target ${formatDateID(row.nextDueDate)}`);
  }

  const historyLine = row.hasServiceHistory
    ? `Servis terakhir ${formatDateID(row.lastServiceDate)} • ${formatNumber(
        row.lastServiceOdo,
        0
      )} km`
    : "Belum ada catatan servis untuk komponen ini";

  return `
    <div class="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <p class="text-sm font-semibold text-slate-800 break-words">${escapeHtml(
            row.categoryName
          )}</p>
          <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
            ${escapeHtml(typeInfo.label)}
          </span>
          <span class="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700">
            ${escapeHtml(row.badgeLabel)}
          </span>
        </div>
        <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(historyLine)}</p>
        ${
          scheduleParts.length
            ? `<p class="text-[11px] text-slate-500 tabular-nums">${escapeHtml(
                scheduleParts.join(" • ")
              )}</p>`
            : ""
        }
      </div>
      <span class="shrink-0 self-start rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums sm:self-auto ${badgeClass}">
        ${escapeHtml(statusText)}
      </span>
    </div>
  `;
}

/**
 * @param {import("../../types.js").Vehicle | null} vehicle
 * @param {import("../../types.js").MaintenanceLog[]} [maintenanceLogs=[]]
 * @param {string} [todayIso]
 * @returns {string}
 */
export function renderOilReminderRow(vehicle, maintenanceLogs = [], todayIso = getLocalTodayIso()) {
  if (!vehicle) return "";

  const reminder = resolveOilChangeReminder({
    vehicle,
    maintenanceLogs,
    todayIso
  });

  if (!reminder.hasHistory) {
    return `
      <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-3.5 py-2.5">
        <p class="text-sm font-semibold text-slate-800">Ganti Oli Mesin (Bulanan)</p>
        <p class="mt-0.5 text-xs text-slate-500">
          Belum ada catatan ganti oli. Catat servis oli untuk memulai jadwal bulanan otomatis.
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
    <div class="flex flex-col gap-2 rounded-xl border border-sky-200 bg-sky-50/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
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
 * Builds the rules table body rows.
 *
 * @param {import("../../types.js").VehicleComponentRule[]} rules
 * @returns {string}
 */
export function buildRulesTableRows(rules) {
  if (!rules.length) {
    return `<tr><td colspan="7" class="px-2 py-6 text-center text-sm text-slate-500">Belum ada aturan komponen untuk kendaraan ini.</td></tr>`;
  }

  return rules
    .map((rule) => {
      const normalizedType = String(rule.vehicle_type || "all").trim().toLowerCase();
      const typeInfo = VEHICLE_TYPE_BADGE[normalizedType] || VEHICLE_TYPE_BADGE.all;
      const maxKm = Number(rule.default_max_km ?? rule.interval_km ?? 0);
      const maxMonths = Number(rule.default_max_months ?? rule.interval_months ?? 0);
      const warnPct = Number(rule.warn_threshold_pct ?? 75);
      const critPct = Number(rule.crit_threshold_pct ?? 90);

      return `
        <tr class="align-top">
          <td class="px-2 py-2.5">
            <p class="text-sm font-semibold text-slate-900 break-words">${escapeHtml(
              rule.category_name
            )}</p>
            ${
              rule.description
                ? `<p class="mt-0.5 text-[11px] text-slate-500 break-words">${escapeHtml(
                    rule.description
                  )}</p>`
                : ""
            }
          </td>
          <td class="px-2 py-2.5">
            <span class="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700">
              ${escapeHtml(rule.badge_label)}
            </span>
          </td>
          <td class="px-2 py-2.5">
            <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
              ${escapeHtml(typeInfo.label)}
            </span>
          </td>
          <td class="px-2 py-2.5 text-right font-semibold text-slate-800 tabular-nums">
            ${maxKm > 0 ? `${formatNumber(maxKm, 0)} km` : "—"}
          </td>
          <td class="px-2 py-2.5 text-right font-semibold text-slate-800 tabular-nums">
            ${maxMonths > 0 ? `${maxMonths} bln` : "—"}
          </td>
          <td class="px-2 py-2.5 text-right text-amber-700 tabular-nums">${warnPct}%</td>
          <td class="px-2 py-2.5 text-right text-rose-700 tabular-nums">${critPct}%</td>
        </tr>
      `;
    })
    .join("");
}
