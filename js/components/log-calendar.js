import {
  addDaysToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  formatDateID,
  formatMonthYearID,
  getLocalTodayIso
} from "../utils/date.js";
import { escapeHtml } from "../utils/dom.js";
import { formatIDR, formatNumber } from "../utils/metrics.js";

/**
 * Monthly calendar view for the log history page. Pure markup builders plus a
 * small entry collector; all state stays in the page controller so switching
 * months or dates never triggers a Supabase query.
 *
 * @module components/log-calendar
 */

const WEEKDAY_LABELS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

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

const PAYMENT_KEYWORDS = ["pajak", "stnk", "plat", "samsat", "perpanjang"];

/**
 * @typedef {Object} CalendarEntry
 * @property {string} id
 * @property {string} date
 * @property {"fuel" | "service" | "payment" | "reminder"} kind
 * @property {string} title
 * @property {string} label
 * @property {number} cost
 * @property {boolean} reminder
 * @property {"amber" | "rose"} tone
 * @property {"" | "oil" | "tax" | "plate" | "service"} action
 * @property {string} actionRuleId
 * @property {string} whatsappUrl
 * @property {any} [log]
 */

/**
 * @typedef {Object} CalendarCell
 * @property {string} iso
 * @property {number} day
 * @property {boolean} inMonth
 * @property {boolean} isToday
 */

/**
 * Builds a calendar entry with the shared defaults filled in.
 *
 * @param {Partial<CalendarEntry> & Pick<CalendarEntry, "id" | "date" | "kind" | "title">} entry
 * @returns {CalendarEntry}
 */
function makeEntry(entry) {
  return {
    label: "",
    cost: 0,
    reminder: false,
    tone: "amber",
    action: "",
    actionRuleId: "",
    whatsappUrl: "",
    ...entry
  };
}

/**
 * @param {string} monthKey
 * @param {number} delta
 * @returns {string}
 */
export function shiftMonthKey(monthKey, delta) {
  const match = /^(\d{4})-(\d{2})/.exec(String(monthKey || ""));
  const today = getLocalTodayIso();
  const year = match ? Number(match[1]) : Number(today.slice(0, 4));
  const monthIndex = match ? Number(match[2]) - 1 : Number(today.slice(5, 7)) - 1;

  const total = monthIndex + Math.round(delta);
  const targetYear = year + Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12;

  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}`;
}

/**
 * Builds a Monday-first month matrix with UTC-safe ISO dates.
 *
 * @param {string} monthKey
 * @param {string} [todayIso]
 * @returns {{ monthKey: string, label: string, weekdayLabels: string[], weeks: CalendarCell[][] }}
 */
export function buildMonthGrid(monthKey, todayIso = getLocalTodayIso()) {
  const match = /^(\d{4})-(\d{2})/.exec(String(monthKey || ""));
  const today = extractIsoDate(todayIso) || getLocalTodayIso();
  const year = match ? Number(match[1]) : Number(today.slice(0, 4));
  const monthIndex = match ? Number(match[2]) - 1 : Number(today.slice(5, 7)) - 1;
  const normalizedKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

  const firstIso = `${normalizedKey}-01`;
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const leading = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;

  /** @type {CalendarCell[]} */
  const cells = [];
  for (let index = 0; index < totalCells; index += 1) {
    const iso = addDaysToIsoDate(firstIso, index - leading);
    const day = Number(iso.slice(8, 10));
    cells.push({
      iso,
      day,
      inMonth: iso.slice(0, 7) === normalizedKey,
      isToday: iso === today
    });
  }

  /** @type {CalendarCell[][]} */
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }

  return {
    monthKey: normalizedKey,
    label: formatMonthYearID(normalizedKey),
    weekdayLabels: WEEKDAY_LABELS,
    weeks
  };
}

/**
 * @param {string} title
 * @returns {boolean}
 */
function isPaymentLog(title) {
  const lower = String(title || "").toLowerCase();
  return PAYMENT_KEYWORDS.some((keyword) => lower.includes(keyword));
}

/**
 * @param {string} date
 * @param {string} todayIso
 * @returns {"amber" | "rose"}
 */
function reminderTone(date, todayIso) {
  return diffCalendarDaysIso(todayIso, date) < 0 ? "rose" : "amber";
}

/**
 * Flattens fuel logs, maintenance logs and due reminders into calendar entries.
 *
 * @param {{
 *   fuelLogs?: import("../types.js").FuelLog[],
 *   maintenanceLogs?: import("../types.js").MaintenanceLog[],
 *   reminders?: Array<{
 *     id: string,
 *     date: string,
 *     title: string,
 *     label: string,
 *     action: "" | "oil" | "tax" | "plate" | "service",
 *     actionRuleId?: string,
 *     whatsappUrl?: string
 *   }>,
 *   searchQuery?: string,
 *   category?: "fuel" | "maintenance" | "all",
 *   showReminders?: boolean,
 *   todayIso?: string
 * }} [params]
 * @returns {CalendarEntry[]}
 */
export function collectCalendarEntries({
  fuelLogs = [],
  maintenanceLogs = [],
  reminders = [],
  searchQuery = "",
  category = "all",
  showReminders = true,
  todayIso = getLocalTodayIso()
} = {}) {
  const query = String(searchQuery || "").trim().toLowerCase();
  const today = extractIsoDate(todayIso) || getLocalTodayIso();

  /** @type {CalendarEntry[]} */
  const entries = [];

  if (category === "fuel" || category === "all") {
    for (const log of fuelLogs) {
      const date = extractIsoDate(log.logged_at);
      if (!date) continue;

      const haystack = [
        log.fuel_brand,
        log.station_name,
        date,
        String(log.odometer_km ?? "")
      ]
        .join(" ")
        .toLowerCase();
      if (query && !haystack.includes(query)) continue;

      entries.push(
        makeEntry({
          id: `fuel-${log.id}`,
          date,
          kind: "fuel",
          title: String(log.fuel_brand || "BBM"),
          label: `${formatNumber(log.liters, 2)} L`,
          cost: Number(log.total_cost) || 0,
          log
        })
      );
    }
  }

  if (category === "maintenance" || category === "all") {
    for (const log of maintenanceLogs) {
      const date = extractIsoDate(log.logged_at);
      if (!date) continue;

      const haystack = [log.title, log.workshop_name, log.category, date]
        .join(" ")
        .toLowerCase();
      if (query && !haystack.includes(query)) continue;

      const payment = isPaymentLog(log.title);
      entries.push(
        makeEntry({
          id: `maint-${log.id}`,
          date,
          kind: payment ? "payment" : "service",
          title: String(log.title || "Servis"),
          label: payment ? "Pembayaran" : "Servis",
          cost: Number(log.total_cost) || 0,
          log
        })
      );
    }
  }

  if (showReminders) {
    for (const reminder of reminders) {
      const date = extractIsoDate(reminder.date);
      if (!date) continue;
      if (query && !String(reminder.title || "").toLowerCase().includes(query)) continue;

      entries.push(
        makeEntry({
          id: reminder.id,
          date,
          kind: "reminder",
          title: reminder.title,
          label: reminder.label,
          reminder: true,
          tone: reminderTone(date, today),
          action: reminder.action,
          actionRuleId: reminder.actionRuleId || "",
          whatsappUrl: reminder.whatsappUrl || ""
        })
      );
    }
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.reminder !== b.reminder) return a.reminder ? 1 : -1;
    return a.title.localeCompare(b.title, "id");
  });

  return entries;
}

/**
 * Reminders use the dashed tone palette; logs use the solid kind palette.
 *
 * @param {CalendarEntry} entry
 * @returns {{ solid: string, dot: string }}
 */
function resolveEntryStyle(entry) {
  if (entry.reminder) return REMINDER_STYLES[entry.tone] || REMINDER_STYLES.amber;
  return KIND_STYLES[entry.kind] || KIND_STYLES.service;
}

/**
 * @param {CalendarEntry} entry
 * @returns {string}
 */
function renderDesktopBadge(entry) {
  const style = resolveEntryStyle(entry);
  return `<span class="block truncate rounded px-1 py-0.5 text-[10px] font-semibold ${style.solid}">${escapeHtml(
    entry.title
  )}</span>`;
}

/**
 * @param {CalendarEntry} entry
 * @returns {string}
 */
function renderMobileDot(entry) {
  const style = resolveEntryStyle(entry);
  const size = entry.reminder ? "h-2 w-2" : "h-1.5 w-1.5";
  return `<span class="${size} shrink-0 rounded-full ${style.dot}"></span>`;
}

/**
 * @param {CalendarCell} cell
 * @param {CalendarEntry[]} cellEntries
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
 *   panelEntries: CalendarEntry[],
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
 *   entries: CalendarEntry[],
 *   renderEntryRow: (entry: CalendarEntry) => string,
 *   renderReminderRow: (entry: CalendarEntry) => string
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

  /** @type {Map<string, CalendarEntry[]>} */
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
 * @param {CalendarEntry} entry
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
