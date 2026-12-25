import { createMaintenanceLog } from "../../../services/vehicle-service.js";
import { filterRulesByVehicleType } from "../../../utils/component-rules.js";
import { extractIsoDate, getLocalTodayIso } from "../../../utils/date.js";
import {
  closeModal,
  createModalSubmitHandler,
  openModal,
  qs,
  setInputValue,
  setModalError,
  showToast
} from "../../../utils/dom.js";
import { parseNumericInput, summarizeVehicleTelemetry } from "../../../utils/metrics.js";
import { renderMaintCategoryOptions, updateMaintIntervalHint } from "../views/form-options.js";
import { saveOrQueue, validateNumericFields } from "./shared.js";

/**
 * Maintenance (workshop) dialog.
 *
 * @module controllers/dashboard/dialogs/maint-dialog
 */

/**
 * @param {import("./shared.js").DashboardDialogContext} ctx
 * @param {{ openAddVehicleModal: () => void }} deps
 */
export function registerMaintDialog(
  { state, getActiveVehicle, ensureAdminOrToast, onDataChanged },
  { openAddVehicleModal }
) {
  /**
   * @param {string} [preselectedRuleId]
   * @param {{ date?: string }} [options]
   */
  const openMaintModalWithRule = (preselectedRuleId, options = {}) => {
    if (!ensureAdminOrToast()) return;
    const active = getActiveVehicle();
    if (!active) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      openAddVehicleModal();
      return;
    }

    setModalError("modal-add-maint", "");
    const telemetry = summarizeVehicleTelemetry(
      active,
      state.fuelLogs,
      state.maintenanceLogs,
      getLocalTodayIso()
    );

    const applicableRules = filterRulesByVehicleType(state.componentRules, active, "AUTO");
    renderMaintCategoryOptions(applicableRules, preselectedRuleId);

    const lastMaint = state.maintenanceLogs[0];
    setInputValue("#maint-date", extractIsoDate(options.date) || getLocalTodayIso());
    setInputValue("#maint-odometer", String(telemetry.currentOdometer || ""));
    setInputValue("#maint-next-due", "");

    const workshopInput = /** @type {HTMLInputElement | null} */ (qs("#maint-workshop"));
    if (workshopInput && !workshopInput.value && lastMaint?.workshop_name) {
      workshopInput.value = lastMaint.workshop_name;
    }

    const titleInput = /** @type {HTMLInputElement | null} */ (
      qs('#form-add-maint input[name="title"]')
    );
    if (titleInput) {
      const rule = preselectedRuleId
        ? state.componentRules.find((r) => r.id === preselectedRuleId)
        : null;
      titleInput.value = rule ? rule.category_name : "";
    }

    updateMaintIntervalHint();
    openModal("modal-add-maint");
  };

  qs("#btn-open-maint-modal")?.addEventListener("click", () => openMaintModalWithRule());

  qs("#form-add-maint")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-add-maint",
      buttonSelector: "#btn-submit-maint",
      fallbackError: "Gagal menyimpan catatan servis.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData, form) => {
        const check = validateNumericFields([
          { id: "maint-odometer", label: "Odometer", allowZero: true, max: 2_000_000 },
          { id: "maint-next-due", label: "Jatuh tempo km", allowZero: true, max: 2_000_000 },
          { id: "maint-total", label: "Biaya servis", max: 100_000_000 }
        ]);
        if (!check.ok) throw new Error(check.firstError);

        const nextDueKm = check.values["maint-next-due"];
        const loggedAt = String(formData.get("logged_at") || "");
        const payload = {
          vehicle_id: state.activeVehicleId,
          logged_at: loggedAt,
          odometer_km: check.values["maint-odometer"],
          category: String(formData.get("category") || "other"),
          title: String(formData.get("title") || ""),
          workshop_name: String(formData.get("workshop_name") || ""),
          total_cost: check.values["maint-total"],
          next_due_km: nextDueKm > 0 ? nextDueKm : null,
          notes: String(formData.get("notes") || "")
        };

        const result = await saveOrQueue({
          kind: "maintenance",
          payload,
          create: createMaintenanceLog,
          loggedAt
        });

        form.reset();
        closeModal("modal-add-maint");

        if (result.queued) {
          showToast(
            "Offline: catatan servis disimpan di perangkat dan akan disinkronkan otomatis.",
            "info"
          );
          return;
        }

        await onDataChanged({ loggedAt });
        showToast("Catatan servis berhasil disimpan.", "success");
      }
    })
  );

  return { openMaintModalWithRule };
}
