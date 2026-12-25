import { escapeHtml } from "../../utils/dom.js";
import { formatIDR } from "../../utils/metrics.js";

/**
 * Reusable calendar chrome: style palettes, day cells, header, and legend.
 *
 * @module components/calendar/parts
 */

export const KIND_STYLES = {
  fuel: { solid: "bg-sky-600 text-white", dot: "bg-sky-600" },
  service: { solid: "bg-orange-500 text-white", dot: "bg-orange-500" },
  payment: { solid: "bg-emerald-600 text-white", dot: "bg-emerald-600" },
  trip: { solid: "bg-violet-600 text-white", dot: "bg-violet-600" }
};

export const REMINDER_STYLES = {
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
export function resolveEntryStyle(entry) {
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
export function renderCell(cell, cellEntries, selectedDate) {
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
export function renderCalendarHeader(grid, totalCost, transactionCount) {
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
export function renderCalendarLegend(showReminders) {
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
          <span class="h-2 w-2 rounded-full bg-violet-600"></span> Perjalanan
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
