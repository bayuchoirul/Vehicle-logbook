import { formatDateID, getLocalTodayIso } from "../../utils/date.js";
import { escapeHtml } from "../../utils/dom.js";
import {
  buildOilReminderMessage,
  buildOilReminderWhatsAppUrl,
  resolveOilChangeReminder
} from "../../utils/oil-reminder.js";

/**
 * Renders the monthly engine oil reminder card with its H-3 schedule and a
 * WhatsApp share link. Shared by the dashboard and the components page.
 *
 * @param {import("../../types.js").Vehicle | null} vehicle
 * @param {import("../../types.js").MaintenanceLog[]} [maintenanceLogs=[]]
 * @param {string} [todayIso]
 * @returns {string}
 */
export function renderOilReminderCard(vehicle, maintenanceLogs = [], todayIso = getLocalTodayIso()) {
  if (!vehicle) return "";

  const reminder = resolveOilChangeReminder({ vehicle, maintenanceLogs, todayIso });

  if (!reminder.hasHistory) {
    return `
      <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-3.5 py-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-slate-800">Ganti Oli Mesin (Bulanan)</p>
            <p class="mt-0.5 text-xs text-slate-500">
              Belum ada catatan ganti oli. Catat servis oli pertama untuk memulai jadwal bulanan otomatis.
            </p>
          </div>
          <button
            type="button"
            data-log-oil-change
            class="shrink-0 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-sky-700"
          >
            Catat Ganti Oli
          </button>
        </div>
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

  const barClass =
    reminder.status === "overdue"
      ? "bg-rose-500"
      : reminder.status === "due-today" || reminder.status === "due-soon"
        ? "bg-amber-500"
        : "bg-emerald-500";

  const message = buildOilReminderMessage({ vehicle, reminder, todayIso });
  const waUrl = buildOilReminderWhatsAppUrl(vehicle.whatsapp_number, message);
  const progress = Math.max(0, Math.min(100, Number(reminder.progressPct) || 0));

  return `
    <div class="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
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
          <button
            type="button"
            data-log-oil-change
            class="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sudah Ganti Oli
          </button>
        </div>
      </div>

      <div class="mt-2 flex items-center gap-2">
        <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/80">
          <div class="${barClass} h-full rounded-full transition-all" style="width: ${progress}%"></div>
        </div>
        <span class="shrink-0 text-[10px] font-semibold text-slate-500 tabular-nums">
          ${progress}% dari ${reminder.intervalDays} hari
        </span>
      </div>
    </div>
  `;
}
