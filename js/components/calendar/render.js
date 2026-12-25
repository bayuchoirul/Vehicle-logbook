import { diffCalendarDaysIso, formatDateID, getLocalTodayIso } from "../../utils/date.js";
import { escapeHtml } from "../../utils/dom.js";
import { buildMonthGrid } from "./model.js";
import {
  REMINDER_STYLES,
  renderCalendarHeader,
  renderCalendarLegend,
  renderCell
} from "./parts.js";

/**
 * Pure HTML renderers for the monthly log calendar card and reminder rows.
 *
 * @module components/calendar/render
 */

/**
 * Detail panel below the grid: selected date rows or the whole month.
 *
 * @param {{
 *   panelTitle: string,
 *   panelEntries: import("./model.js").CalendarEntry[],
 *   panelRows: string,
 *   selectedDate: string | null,
 *   emptyMessage: string,
 *   addButtonDate: string
 * }} params
 * @returns {string}
 */
function renderCalendarPanel({
  panelTitle,
  panelEntries,
  panelRows,
  selectedDate,
  emptyMessage,
  addButtonDate
}) {
  return `
    <div class="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-bold text-slate-900 dark:text-slate-100">${escapeHtml(panelTitle)}</p>
        ${
          selectedDate
            ? `<button
                type="button"
                data-cal-show-all
                class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Tampilkan Semua Bulan
              </button>`
            : ""
        }
      </div>

      <div class="mt-2">
        ${
          panelEntries.length
            ? `<div class="divide-y divide-slate-100 dark:divide-slate-800">${panelRows}</div>`
            : `<div class="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center dark:border-slate-700 dark:bg-slate-950/40">
                <p class="text-sm text-slate-500 dark:text-slate-400">${escapeHtml(emptyMessage)}</p>
                <button
                  type="button"
                  data-add-log-date="${escapeHtml(addButtonDate)}"
                  class="mt-3 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-900 dark:hover:bg-sky-400"
                >
                  + Tambah Log di Tanggal Ini
                </button>
              </div>`
        }
      </div>
    </div>
  `;
}

/**
 * Renders the whole calendar card: header, grid, legend and detail panel.
 *
 * @param {{
 *   monthKey: string,
 *   todayIso?: string,
 *   selectedDate?: string | null,
 *   showReminders?: boolean,
 *   entries: import("./model.js").CalendarEntry[],
 *   renderEntryRow: (entry: import("./model.js").CalendarEntry) => string,
 *   renderReminderRow: (entry: import("./model.js").CalendarEntry) => string
 * }} params
 * @returns {string}
 */
export function renderLogCalendar({
  monthKey,
  todayIso = getLocalTodayIso(),
  selectedDate = null,
  showReminders = true,
  entries,
  renderEntryRow,
  renderReminderRow
}) {
  const grid = buildMonthGrid(monthKey, todayIso);
  const monthEntries = entries.filter((entry) => entry.date.slice(0, 7) === grid.monthKey);

  const historical = monthEntries.filter((entry) => !entry.reminder);
  const totalCost = historical.reduce((acc, entry) => acc + entry.cost, 0);

  /** @type {Map<string, import("./model.js").CalendarEntry[]>} */
  const byDate = new Map();
  for (const entry of monthEntries) {
    const bucket = byDate.get(entry.date);
    if (bucket) bucket.push(entry);
    else byDate.set(entry.date, [entry]);
  }

  const gridHtml = grid.weeks
    .map(
      (week) =>
        `<div class="grid grid-cols-7 gap-1">${week
          .map((cell) => renderCell(cell, byDate.get(cell.iso) || [], selectedDate))
          .join("")}</div>`
    )
    .join("");

  const panelEntries = selectedDate
    ? monthEntries.filter((entry) => entry.date === selectedDate)
    : monthEntries;

  const panelTitle = selectedDate
    ? `Log ${formatDateID(selectedDate)}`
    : `Semua log ${grid.label}`;

  const panelRows = panelEntries
    .map((entry) => (entry.reminder ? renderReminderRow(entry) : renderEntryRow(entry)))
    .join("");

  const emptyMessage = selectedDate
    ? "Belum ada catatan pada tanggal ini."
    : "Belum ada catatan pada bulan ini.";

  return `
    ${renderCalendarHeader(grid, totalCost, historical.length)}

    ${renderCalendarLegend(showReminders)}

    <div class="mt-3 grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-400">
      ${grid.weekdayLabels.map((label) => `<span>${label}</span>`).join("")}
    </div>

    <div class="mt-1 space-y-1">${gridHtml}</div>

    ${renderCalendarPanel({
      panelTitle,
      panelEntries,
      panelRows,
      selectedDate,
      emptyMessage,
      addButtonDate: selectedDate || ""
    })}
  `;
}

/**
 * Renders one due-reminder row with its quick actions.
 *
 * @param {import("./model.js").CalendarEntry} entry
 * @param {string} [todayIso]
 * @returns {string}
 */
export function renderReminderRow(entry, todayIso = getLocalTodayIso()) {
  const style = REMINDER_STYLES[entry.tone];
  const days = diffCalendarDaysIso(todayIso, entry.date);
  const statusText =
    days < 0
      ? `Terlambat ${Math.abs(days)} hari`
      : days === 0
        ? "Jatuh tempo hari ini"
        : `${days} hari lagi`;

  const quickHref =
    entry.action === "tax"
      ? "./index.html?pay=tax"
      : entry.action === "plate"
        ? "./index.html?pay=plate"
        : entry.action === "oil" || entry.action === "service"
          ? `./index.html?add=maint${entry.actionRuleId ? `&rule=${encodeURIComponent(entry.actionRuleId)}` : ""}`
          : "";

  const quickLabel = entry.action === "oil" ? "Sudah Ganti Oli" : entry.action ? "Sudah Bayar" : "";

  return `
    <div class="flex flex-wrap items-center justify-between gap-2 py-3">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-sm font-bold text-slate-900 dark:text-slate-100">${escapeHtml(entry.title)}</p>
          <span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${style.solid}">${escapeHtml(
            statusText
          )}</span>
        </div>
        <p class="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">Jatuh tempo: ${escapeHtml(
          formatDateID(entry.date)
        )}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        ${
          entry.whatsappUrl
            ? `<a
                href="${escapeHtml(entry.whatsappUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
              >
                Kirim WhatsApp
              </a>`
            : ""
        }
        ${
          quickHref
            ? `<a
                href="${escapeHtml(quickHref)}"
                class="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                ${escapeHtml(quickLabel)}
              </a>`
            : ""
        }
      </div>
    </div>
  `;
}
