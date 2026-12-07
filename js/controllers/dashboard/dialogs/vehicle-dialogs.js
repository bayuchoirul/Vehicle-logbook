import {
  createVehicle,
  listVehicles,
  updateVehicle
} from "../../../services/vehicle-service.js";
import { getVehicleMotorType } from "../../../utils/component-rules.js";
import { getLocalTodayIso } from "../../../utils/date.js";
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
import { renderFuelSelectOptions } from "../views/form-options.js";

/**
 * Add/edit vehicle dialogs.
 *
 * @module controllers/dashboard/dialogs/vehicle-dialogs
 */

/**
 * @param {import("./shared.js").DashboardDialogContext} ctx
 */
export function registerVehicleDialogs({
  state,
  getActiveVehicle,
  ensureAdminOrToast,
  onVehicleCreated,
  onVehicleUpdated
}) {
  const openAddVehicleModal = () => {
    if (!ensureAdminOrToast()) return;
    setModalError("modal-add-vehicle", "");
    setInputValue("#add-vehicle-type", "matic");
    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#vehicle-fuel-type")),
      state.fuelPrices,
      "Pertamax"
    );
    openModal("modal-add-vehicle");
  };

  const openEditVehicleModal = () => {
    if (!ensureAdminOrToast()) return;
    const vehicle = getActiveVehicle();
    if (!vehicle) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      openAddVehicleModal();
      return;
    }

    setModalError("modal-edit-vehicle", "");
    const telemetry = summarizeVehicleTelemetry(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      getLocalTodayIso()
    );

    setInputValue("#edit-vehicle-name", vehicle.name || "");
    setInputValue("#edit-vehicle-type", getVehicleMotorType(vehicle));
    setInputValue("#edit-vehicle-plate", vehicle.plate_number || "");
    setInputValue("#edit-vehicle-whatsapp", vehicle.whatsapp_number || "");
    setInputValue("#edit-vehicle-tank", String(vehicle.tank_capacity_liters ?? 3.7));
    setInputValue("#edit-vehicle-brand-model", vehicle.brand_model || "");
    setInputValue("#edit-vehicle-initial-odo", String(vehicle.initial_odometer_km ?? 0));
    setInputValue(
      "#edit-vehicle-current-odo",
      String(telemetry.currentOdometer ?? vehicle.initial_odometer_km ?? 0)
    );
    setInputValue(
      "#edit-vehicle-tax-due",
      vehicle.tax_due_date ? String(vehicle.tax_due_date).slice(0, 10) : ""
    );
    setInputValue(
      "#edit-vehicle-plate-due",
      vehicle.plate_due_date ? String(vehicle.plate_due_date).slice(0, 10) : ""
    );

    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#edit-vehicle-fuel-type")),
      state.fuelPrices,
      vehicle.fuel_type || "Pertamax"
    );
    openModal("modal-edit-vehicle");
  };

  qs("#btn-open-vehicle-modal")?.addEventListener("click", openAddVehicleModal);
  qs("#btn-empty-add-vehicle")?.addEventListener("click", openAddVehicleModal);
  qs("#btn-open-edit-vehicle-modal")?.addEventListener("click", openEditVehicleModal);

  qs("#form-add-vehicle")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-add-vehicle",
      buttonSelector: "#btn-submit-vehicle",
      fallbackError: "Gagal menambahkan kendaraan.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData, form) => {
        const vehicleType =
          String(formData.get("vehicle_type") || "matic") === "bebek" ? "bebek" : "matic";
        const created = await createVehicle({
          name: String(formData.get("name") || ""),
          vehicle_type: vehicleType,
          plate_number: String(formData.get("plate_number") || ""),
          whatsapp_number: String(formData.get("whatsapp_number") || ""),
          fuel_type: String(formData.get("fuel_type") || "Pertamax"),
          tank_capacity_liters: parseNumericInput(formData.get("tank_capacity_liters"), 3.7),
          initial_odometer_km: parseNumericInput(formData.get("initial_odometer_km"), 0),
          tax_due_date: String(formData.get("tax_due_date") || "") || null,
          plate_due_date: String(formData.get("plate_due_date") || "") || null
        });

        form.reset();
        closeModal("modal-add-vehicle");
        await onVehicleCreated({ ...created, vehicle_type: created.vehicle_type || vehicleType });
        showToast(`Kendaraan "${created.name}" berhasil ditambahkan.`, "success");
      }
    })
  );

  qs("#form-edit-vehicle")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-edit-vehicle",
      buttonSelector: "#btn-submit-edit-vehicle",
      fallbackError: "Gagal memperbarui kendaraan.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData) => {
        const vehicle = getActiveVehicle();
        if (!vehicle) return;

        const vehicleType =
          String(formData.get("vehicle_type") || "matic") === "bebek" ? "bebek" : "matic";
        const telemetryBefore = summarizeVehicleTelemetry(
          vehicle,
          state.fuelLogs,
          state.maintenanceLogs,
          getLocalTodayIso()
        );

        const parsedInitialOdo = parseNumericInput(
          formData.get("initial_odometer_km"),
          Number(vehicle.initial_odometer_km ?? 0)
        );
        const parsedCurrentOdo = parseNumericInput(
          formData.get("current_odometer_km"),
          telemetryBefore.currentOdometer
        );

        if (
          !Number.isFinite(parsedInitialOdo) ||
          parsedInitialOdo < 0 ||
          !Number.isFinite(parsedCurrentOdo) ||
          parsedCurrentOdo < 0
        ) {
          throw new Error("Nilai odometer harus berupa angka valid (>= 0).");
        }
        if (parsedCurrentOdo < parsedInitialOdo) {
          throw new Error("Odometer Terkini tidak boleh lebih kecil dari Odometer Awal.");
        }

        const effectiveInitialOdo =
          parsedCurrentOdo > telemetryBefore.currentOdometer
            ? Math.max(parsedInitialOdo, parsedCurrentOdo)
            : parsedInitialOdo;

        const updated = await updateVehicle(vehicle.id, {
          name: String(formData.get("name") || "").trim(),
          vehicle_type: vehicleType,
          plate_number: String(formData.get("plate_number") || "").trim() || null,
          whatsapp_number: String(formData.get("whatsapp_number") || "").trim() || null,
          brand_model: String(formData.get("brand_model") || "").trim() || null,
          fuel_type: String(formData.get("fuel_type") || "Pertamax"),
          tank_capacity_liters: parseNumericInput(formData.get("tank_capacity_liters"), 3.7),
          initial_odometer_km: effectiveInitialOdo,
          tax_due_date: String(formData.get("tax_due_date") || "") || null,
          plate_due_date: String(formData.get("plate_due_date") || "") || null
        });

        const freshList = await listVehicles();
        state.vehicles = freshList.map((item) =>
          item.id === vehicle.id
            ? { ...item, ...updated, vehicle_type: updated.vehicle_type || vehicleType }
            : item
        );

        onVehicleUpdated();
        closeModal("modal-edit-vehicle");
        showToast(`Profil "${updated.name || vehicle.name}" berhasil diperbarui.`, "success");
      }
    })
  );

  return { openAddVehicleModal, openEditVehicleModal };
}
