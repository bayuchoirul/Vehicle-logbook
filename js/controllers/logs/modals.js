import { extractIsoDate, getLocalTodayIso } from "../../utils/date.js";
import { openModal, qs, setInputValue, setModalError, showToast } from "../../utils/dom.js";
import { ensureAdminOrToast } from "./state.js";

/**
 * Edit/add modal launchers and delete confirmation helper for the logs page.
 *
 * @module controllers/logs/modals
 */

/**
 * @param {import("../../types.js").FuelLog} log
 */
export function openEditFuelModal(log) {
  setModalError("modal-edit-fuel", "");
  setInputValue("#edit-fuel-id", log.id);
  setInputValue("#edit-fuel-date", String(log.logged_at).slice(0, 10));
  setInputValue("#edit-fuel-odometer", String(log.odometer_km));
  setInputValue("#edit-fuel-brand", log.fuel_brand || "Pertamax");
  setInputValue("#edit-fuel-price", String(log.price_per_liter ?? ""));
  setInputValue("#edit-fuel-total", String(log.total_cost));
  setInputValue("#edit-fuel-station", log.station_name || "");
  const fullCheck = /** @type {HTMLInputElement | null} */ (qs("#edit-fuel-full"));
  if (fullCheck) fullCheck.checked = Boolean(log.is_full_tank);
  openModal("modal-edit-fuel");
}

/**
 * @param {import("../../types.js").MaintenanceLog} log
 */
export function openEditMaintModal(log) {
  setModalError("modal-edit-maint", "");
  setInputValue("#edit-maint-id", log.id);
  setInputValue("#edit-maint-date", String(log.logged_at).slice(0, 10));
  setInputValue("#edit-maint-odometer", String(log.odometer_km));
  setInputValue("#edit-maint-category", log.category || "other");
  setInputValue("#edit-maint-cost", String(log.total_cost));
  setInputValue("#edit-maint-title", log.title || "");
  setInputValue("#edit-maint-workshop", log.workshop_name || "");
  setInputValue("#edit-maint-next-due", log.next_due_km ? String(log.next_due_km) : "");
  openModal("modal-edit-maint");
}

/**
 * @param {{
 *   confirmText: string,
 *   successText: string,
 *   errorText: string,
 *   removeFn: () => Promise<void>,
 *   reloadLogs: () => Promise<void>
 * }} params
 */
export async function confirmAndDeleteLog({
  confirmText,
  successText,
  errorText,
  removeFn,
  reloadLogs
}) {
  if (!ensureAdminOrToast("menghapus log")) return;
  if (!window.confirm(confirmText)) return;
  try {
    await removeFn();
    await reloadLogs();
    showToast(successText, "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : errorText, "error");
  }
}

/**
 * @param {string} dateIso
 */
export function openAddLogModal(dateIso) {
  setInputValue("#add-log-date", extractIsoDate(dateIso) || getLocalTodayIso());
  openModal("modal-add-log-date");
}

/**
 * @param {"fuel" | "maint"} kind
 */
export function goToAddLog(kind) {
  const dateInput = /** @type {HTMLInputElement | null} */ (qs("#add-log-date"));
  const date = extractIsoDate(dateInput?.value) || getLocalTodayIso();
  window.location.href = `./index.html?add=${kind}&date=${encodeURIComponent(date)}`;
}
