import {
  createMaintenanceLog,
  updateVehicle
} from "../../../services/vehicle-service.js";
import { formatDateID, getLocalTodayIso } from "../../../utils/date.js";
import {
  closeModal,
  createModalSubmitHandler,
  openModal,
  qs,
  setInputValue,
  setModalError,
  showToast
} from "../../../utils/dom.js";
import {
  calculateNextTaxDueDate,
  parseNumericInput,
  summarizeVehicleTelemetry
} from "../../../utils/metrics.js";

/**
 * STNK tax / 5-year plate renewal payment dialog.
 *
 * @module controllers/dashboard/dialogs/tax-dialog
 */

/**
 * @param {import("./shared.js").DashboardDialogContext} ctx
 */
export function registerTaxDialog({ state, getActiveVehicle, ensureAdminOrToast, onDataChanged }) {
  /**
   * @param {"tax" | "plate"} kind
   */
  const openPayTaxModal = (kind) => {
    if (!ensureAdminOrToast()) return;
    const vehicle = getActiveVehicle();
    if (!vehicle) return;

    setModalError("modal-pay-tax", "");
    const todayStr = getLocalTodayIso();
    const currentDue = kind === "plate" ? vehicle.plate_due_date : vehicle.tax_due_date;
    const nextDue = calculateNextTaxDueDate(currentDue, kind, todayStr);

    const titleEl = qs("#pay-tax-modal-title");
    const summaryEl = qs("#pay-tax-summary");
    const prevDueEl = qs("#pay-tax-prev-due");
    const recordCheckbox = /** @type {HTMLInputElement | null} */ (qs("#pay-tax-record-expense"));

    if (titleEl) {
      titleEl.textContent =
        kind === "plate"
          ? "Konfirmasi Perpanjangan Plat 5 Tahunan"
          : "Konfirmasi Pembayaran Pajak STNK";
    }
    if (summaryEl) {
      summaryEl.textContent = `${vehicle.name}${
        vehicle.plate_number ? ` (${vehicle.plate_number})` : ""
      }`;
    }
    if (prevDueEl) {
      prevDueEl.textContent = currentDue
        ? `Jatuh tempo sebelumnya: ${formatDateID(currentDue)} → Diperpanjang ke ${formatDateID(
            nextDue
          )}`
        : `Jatuh tempo berikutnya ditetapkan ke ${formatDateID(nextDue)}`;
    }

    setInputValue("#pay-tax-kind", kind);
    setInputValue("#pay-tax-date", todayStr);
    setInputValue("#pay-tax-next-due", nextDue);
    setInputValue("#pay-tax-cost", "");
    if (recordCheckbox) recordCheckbox.checked = true;
    qs("#pay-tax-expense-fields")?.classList.remove("hidden");

    openModal("modal-pay-tax");
  };

  qs("#form-pay-tax")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-pay-tax",
      buttonSelector: "#btn-submit-pay-tax",
      fallbackError: "Gagal menyimpan pembayaran pajak.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData) => {
        const vehicle = getActiveVehicle();
        if (!vehicle) return;

        const kind = String(formData.get("kind") || "tax") === "plate" ? "plate" : "tax";
        const paidAt = String(formData.get("paid_at") || getLocalTodayIso());
        const nextDueDate = String(formData.get("next_due_date") || "").trim();
        const recordExpense = formData.get("record_expense") === "on";
        const totalCost = parseNumericInput(formData.get("total_cost"), 0);
        const channel = String(formData.get("channel") || "").trim();

        if (!nextDueDate) {
          throw new Error("Tanggal jatuh tempo baru wajib diisi.");
        }

        const vehicleUpdates =
          kind === "plate" ? { plate_due_date: nextDueDate } : { tax_due_date: nextDueDate };

        const updatedVehicle = await updateVehicle(vehicle.id, vehicleUpdates);
        state.vehicles = state.vehicles.map((item) =>
          item.id === vehicle.id ? { ...item, ...updatedVehicle } : item
        );

        if (recordExpense && totalCost > 0) {
          const telemetry = summarizeVehicleTelemetry(
            updatedVehicle,
            state.fuelLogs,
            state.maintenanceLogs,
            getLocalTodayIso()
          );
          const label =
            kind === "plate"
              ? "Perpanjangan STNK & Ganti Plat 5 Tahunan"
              : "Pembayaran Pajak Tahunan (STNK)";

          await createMaintenanceLog({
            vehicle_id: vehicle.id,
            logged_at: paidAt,
            odometer_km: telemetry.currentOdometer,
            category: "other",
            title: label,
            workshop_name: channel || "Samsat / SIGNAL",
            total_cost: totalCost,
            next_due_km: null,
            notes: `Jatuh tempo diperpanjang s.d. ${formatDateID(nextDueDate)}`
          });
        }

        closeModal("modal-pay-tax");
        await onDataChanged();
        showToast(
          kind === "plate"
            ? `Perpanjangan plat 5 tahunan dicatat s.d. ${formatDateID(nextDueDate)}.`
            : `Pajak STNK lunas! Jatuh tempo baru: ${formatDateID(nextDueDate)}.`,
          "success"
        );
      }
    })
  );

  return { openPayTaxModal };
}
