import { ensureAdmin } from "../../utils/admin-guard.js";
import { getLocalTodayIso } from "../../utils/date.js";
import { createVehiclePageState } from "../../utils/page-state.js";

/**
 * Shared mutable state and permission helper for the logs page.
 *
 * @module controllers/logs/state
 */

export const state = {
  ...createVehiclePageState(),
  viewMode: /** @type {"list" | "calendar" | "trips"} */ ("list"),
  currentMonth: getLocalTodayIso().slice(0, 7),
  /** @type {string | null} */
  selectedDate: null,
  showReminders: true,
  searchQuery: "",
  dateFrom: "",
  dateTo: "",
  /** @type {import("../../types.js").Trip[]} */
  trips: []
};

/**
 * @param {string} actionLabel
 * @returns {boolean}
 */
export function ensureAdminOrToast(actionLabel) {
  return ensureAdmin(state.isAdmin, `Hanya user Admin yang dapat ${actionLabel}.`);
}
