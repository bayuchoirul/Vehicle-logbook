import { diffCalendarDaysIso, formatDateID, getLocalTodayIso } from "../../utils/date.js";
import { escapeHtml } from "../../utils/dom.js";
import { formatIDR } from "../../utils/metrics.js";
import { buildMonthGrid } from "./model.js";

/**
 * Pure HTML renderers for the monthly log calendar card and reminder rows.
 *
 * @module components/calendar/render
 */

const KIND_STYLES = {
  fuel: { solid: "bg-sky-600 text-white", dot: "bg-sky-600" },
  service: { solid: "bg-orange-500 text-white", dot: "bg-orange-500" },
  payment: { solid: "bg-emerald-600 text-white", dot: "bg-emerald-600" }
};

const REMINDER_STYLES = {
  amber: {
    solid:
      "border border-dashed border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-500/60 dark:bg-amber-500/15 dark:text-amber-300",
    dot: "border-2 border-amber-500 bg-transparent"
  },
  rose: {
    solid:
      "border border-dashed border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-500/60 dark:bg-rose-500/15 dark:text-rose-300",
    dot: "border-2 border-rose-500 bg-transparent"
  }
};

/**
 * Reminders use the dashed tone palette; logs use the solid kind palette.
 *
 * @param {import("./model.js").CalendarEntry} entry
 * @returns {{ solid: string, dot: string }}
 */
function resolveEntryStyle(entry) {
  if (entry.reminder) return REMINDER_STYLES[entry.tone] || REMINDER_STYLES.amber;
  return KIND_STYLES[entry.kind] || KIND_STYLES.service;
}

/**
 * @param {import("./model.js").CalendarEntry} entry
 * @returns {string}
 */
function renderDesktopBadge(entry) {
  const style = resolveEntryStyle(entry);
  return `<span class="block truncate rounded px-1 py-0.5 text-[10px] font-semibold ${style.solid}">${escapeHtml(
    entry.title
  )}</span>`;
}

/**
 * @param {import("./model.js").CalendarEntry} entry
 * @returns {string}
 */
function renderMobileDot(entry) {
  const style = resolveEntryStyle(entry);
  const size = entry.reminder ? "h-2 w-2" : "h-1.5 w-1.5";
  return `<span class="${size} shrink-0 rounded-full ${style.dot}"></span>`;
}

/**
 * @param {import("./model.js").CalendarCell} cell
 * @param {import("./model.js").CalendarEntry[]} cellEntries
 * @param {string | null} selectedDate
 * @returns {string}
 */
function renderCell(cell, cellEntries, selectedDate) {
  if (!cell.inMonth) {
    return `<div class="min-h-[4.25rem] rounded-lg border border-transparent bg-slate-50/60 p-1.5 md:min-h-[6rem] dark:bg-slate-800/40"></div>`;
  }

  const selected = selectedDate === cell.iso;
  const base =
    "flex min-h-[4.25rem] w-full flex-col rounded-lg border p-1.5 text-left transition md:min-h-[6rem]";
  const tone = selected
    ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500 dark:border-sky-500 dark:bg-sky-500/15 dark:ring-sky-500"
    : cell.isToday
      ? "border-sky-300 bg-white hover:bg-sky-50/60 dark:border-sky-500/50 dark:bg-slate-900 dark:hover:bg-sky-500/10"
      : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800";

  const desktopBadges = cellEntries.slice(0, 2).map(renderDesktopBadge).join("");
  const extra = cellEntries.length - 2;
  const extraHtml =
    extra > 0
      ? `<span class="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">+${extra} lainnya</span>`
      : "";

  const mobileDots = cellEntries.slice(0, 3).map(renderMobileDot).join("");

  return `
    <button
      type="button"
      data-cal-date="${escapeHtml(cell.iso)}"
      aria-pressed="${selected ? "true" : "false"}"
      class="${base} ${tone}"
    >
      <span class="text-[11px] font-bold tabular-nums ${
        selected
          ? "text-sky-700 dark:text-sky-300"
          : cell.isToday
            ? "text-sky-700 dark:text-sky-300"
            : "text-slate-700 dark:text-slate-200"
      }">${cell.day}</span>
      <span class="mt-1 hidden w-full flex-col gap-0.5 md:flex">${desktopBadges}${extraHtml}</span>
      <span class="mt-1 flex flex-wrap items-center gap-1 md:hidden">${mobileDots}</span>
    </button>
  `;
}

/**
 * Month navigation, month label and the month totals.
 *
 * @param {{ label: string }} grid
 * @param {number} totalCost
 * @param {number} transactionCount
 * @returns {string}
 */
function renderCalendarHeader(grid, totalCost, transactionCount) {
  return `
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-cal-nav="-1"
          aria-label="Bulan sebelumnya"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          &lsaquo;
        </button>
        <p class="min-w-[8.5rem] text-center text-sm font-bold text-slate-900 dark:text-slate-100">${escapeHtml(
          grid.label
        )}</p>
        <button
          type="button"
          data-cal-nav="1"
          aria-label="Bulan berikutnya"
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          &rsaquo;
        </button>
        <button
          type="button"
          data-cal-today
          class="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          Hari Ini
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
          ${escapeHtml(formatIDR(totalCost))}
        </span>
        <span class="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
          ${transactionCount} transaksi
        </span>
      </div>
    </div>
  `;
}

/**
 * Colour legend plus the reminder visibility toggle.
 *
 * @param {boolean} showReminders
 * @returns {string}
 */
function renderCalendarLegend(showReminders) {
  return `
    <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 py-2 dark:border-slate-800">
      <div class="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600 dark:text-slate-400">
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full bg-sky-600"></span> Isi BBM
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full bg-orange-500"></span> Servis / Ganti Oli
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full bg-emerald-600"></span> Pembayaran Jasa / Pajak
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full border-2 border-amber-500"></span> Jatuh Tempo
        </span>
      </div>

      <label class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
        <input
          type="checkbox"
          id="calendar-show-reminders"
          ${showReminders ? "checked" : ""}
          class="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 dark:border-slate-600 dark:bg-slate-800"
        />
        Tampilkan Pengingat Jatuh Tempo
      </label>
    </div>
  `;
}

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

  const addButtonDate = selectedDate || "";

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
      addButtonDate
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
