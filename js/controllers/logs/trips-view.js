import { formatDateID, formatMonthYearID } from "../../utils/date.js";
import { escapeHtml, qs } from "../../utils/dom.js";
import { formatNumber } from "../../utils/metrics.js";
import { state } from "./state.js";

/**
 * Trip history view for the logs page.
 *
 * Trips live in the same page as fuel and service logs so one screen answers
 * "what happened to this vehicle". Filtering reuses the same search box and date
 * range as the list view, so switching tabs never loses the active filter.
 *
 * @module controllers/logs/trips-view
 */

/**
 * @param {string} value
 * @returns {string}
 */
function isoDate(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

/**
 * @param {string} date
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
function withinRange(date, from, to) {
  if (!date) return !from && !to;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/**
 * @param {import("../../types.js").Trip} trip
 * @returns {string}
 */
function haystack(trip) {
  return [
    trip.origin,
    trip.destination,
    trip.notes,
    trip.started_at,
    trip.distance_km
  ]
    .filter((part) => part !== null && part !== undefined)
    .join(" ")
    .toLowerCase();
}

/**
 * Filters and sorts trips newest first.
 *
 * @param {import("../../types.js").Trip[]} [trips]
 * @param {{ searchQuery?: string, dateFrom?: string, dateTo?: string }} [filters]
 * @returns {import("../../types.js").Trip[]}
 */
export function filterTrips(trips = [], { searchQuery = "", dateFrom = "", dateTo = "" } = {}) {
  const query = String(searchQuery || "").trim().toLowerCase();
  const from = String(dateFrom || "").slice(0, 10);
  const to = String(dateTo || "").slice(0, 10);

  return trips
    .filter((trip) => {
      const date = isoDate(trip.started_at);
      if (!withinRange(date, from, to)) return false;
      if (query && !haystack(trip).includes(query)) return false;
      return true;
    })
    .sort((a, b) => {
      const dateA = isoDate(a.started_at);
      const dateB = isoDate(b.started_at);
      if (dateA !== dateB) return dateA < dateB ? 1 : -1;
      return String(b.id).localeCompare(String(a.id));
    });
}

/**
 * Groups trips into month buckets, preserving order.
 *
 * @param {import("../../types.js").Trip[]} trips
 * @returns {Array<{ monthKey: string, trips: import("../../types.js").Trip[] }>}
 */
export function groupTripsByMonth(trips) {
  /** @type {Array<{ monthKey: string, trips: import("../../types.js").Trip[] }>} */
  const groups = [];

  for (const trip of trips) {
    const monthKey = isoDate(trip.started_at).slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.monthKey === monthKey) {
      last.trips.push(trip);
    } else {
      groups.push({ monthKey, trips: [trip] });
    }
  }

  return groups;
}

/**
 * @param {import("../../types.js").Trip} trip
 * @returns {string}
 */
export function buildTripRow(trip) {
  const date = isoDate(trip.started_at);
  const distance = Number(trip.distance_km) || 0;
  const odometer =
    trip.odometer_start && trip.odometer_end
      ? `${formatNumber(trip.odometer_start)} → ${formatNumber(trip.odometer_end)} km`
      : "";

  const meta = [date ? formatDateID(date) : "", odometer].filter(Boolean).join(" • ");
  const notes = String(trip.notes || "").trim();

  return `
    <div class="flex items-start justify-between gap-3 py-3" data-trip-id="${escapeHtml(trip.id)}">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
            Perjalanan
          </span>
          <p class="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            ${escapeHtml(trip.origin)} → ${escapeHtml(trip.destination)}
          </p>
        </div>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">${escapeHtml(meta)}</p>
        ${
          notes
            ? `<p class="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">${escapeHtml(notes)}</p>`
            : ""
        }
      </div>
      <div class="shrink-0 text-right">
        <p class="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">${formatNumber(distance)} km</p>
      </div>
    </div>
  `;
}

/**
 * Renders the trip history into `#logs-trips-container`.
 *
 * @returns {void}
 */
export function renderTripsList() {
  const container = qs("#logs-trips-container");
  if (!container) return;

  const trips = filterTrips(state.trips, {
    searchQuery: state.searchQuery,
    dateFrom: state.dateFrom,
    dateTo: state.dateTo
  });

  if (!trips.length) {
    container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Tidak ada perjalanan yang cocok.</p>`;
    return;
  }

  container.innerHTML = groupTripsByMonth(trips)
    .map(
      (group) => `
        <div class="flex items-center justify-between gap-2 pt-3 pb-1">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            ${escapeHtml(group.monthKey ? formatMonthYearID(group.monthKey) : "Tanpa tanggal")}
          </p>
          <span class="text-[11px] font-semibold text-slate-400 tabular-nums dark:text-slate-500">
            ${group.trips.length} perjalanan
          </span>
        </div>
        ${group.trips.map((trip) => buildTripRow(trip)).join("")}
      `
    )
    .join("");
}
