import { createFuelLog } from "../../../services/vehicle-service.js";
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
import { renderFuelSelectOptions } from "../views/form-options.js";
import {
  resolveDefaultFuelOption,
  saveOrQueue,
  updateFuelLitersPreview,
  validateNumericFields
} from "./shared.js";

/**
 * Fuel fill-up dialog.
 *
 * @module controllers/dashboard/dialogs/fuel-dialog
 */

/**
 * @param {import("./shared.js").DashboardDialogContext} ctx
 * @param {{ openAddVehicleModal: () => void }} deps
 */
export function registerFuelDialog(
  { state, getActiveVehicle, ensureAdminOrToast, onDataChanged },
  { openAddVehicleModal }
) {
  /**
   * @param {{ stationName?: string, fuelHint?: string, date?: string }} [prefill]
   */
  const openFuelModal = (prefill = {}) => {
    if (!ensureAdminOrToast()) return;
    const active = getActiveVehicle();
    if (!active) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      openAddVehicleModal();
      return;
    }

    setModalError("modal-add-fuel", "");
    const telemetry = summarizeVehicleTelemetry(
      active,
      state.fuelLogs,
      state.maintenanceLogs,
      getLocalTodayIso()
    );

    const lastFuel = state.fuelLogs[0];
    const defaultFuel = resolveDefaultFuelOption(
      state.fuelPrices,
      prefill.fuelHint || lastFuel?.fuel_brand || active.fuel_type
    );
    const selectedProduct =
      defaultFuel?.product_name || lastFuel?.fuel_brand || active.fuel_type || "Pertamax";

    setInputValue("#fuel-date", extractIsoDate(prefill.date) || getLocalTodayIso());
    setInputValue("#fuel-odometer", String(telemetry.currentOdometer || ""));
    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#fuel-brand")),
      state.fuelPrices,
      selectedProduct
    );

    const refPrice =
      lastFuel &&
      lastFuel.fuel_brand === selectedProduct &&
      Number(lastFuel.price_per_liter) > 0
        ? lastFuel.price_per_liter
        : defaultFuel?.price_per_liter || 0;

    setInputValue("#fuel-price", refPrice > 0 ? String(refPrice) : "");
    setInputValue("#fuel-total", "");

    const stationInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-station"));
    if (stationInput) {
      if (prefill.stationName) {
        stationInput.value = prefill.stationName;
      } else if (!stationInput.value && lastFuel?.station_name) {
        stationInput.value = lastFuel.station_name;
      }
    }

    updateFuelLitersPreview();
    openModal("modal-add-fuel");
  };

  qs("#btn-open-fuel-modal")?.addEventListener("click", () => openFuelModal());

  qs("#form-add-fuel")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-add-fuel",
      buttonSelector: "#btn-submit-fuel",
      fallbackError: "Gagal menyimpan catatan BBM.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData, form) => {
        const loggedAt = String(formData.get("logged_at") || "");

        const check = validateNumericFields([
          { id: "fuel-odometer", label: "Odometer", allowZero: true, max: 2_000_000 },
          { id: "fuel-total", label: "Total biaya", max: 100_000_000 },
          { id: "fuel-price", label: "Harga per liter", max: 1_000_000 }
        ]);
        if (!check.ok) throw new Error(check.firstError);

        const payload = {
          vehicle_id: state.activeVehicleId,
          logged_at: loggedAt,
          odometer_km: check.values["fuel-odometer"],
          total_cost: check.values["fuel-total"],
          price_per_liter: check.values["fuel-price"],
          fuel_brand: String(formData.get("fuel_brand") || "Pertamax"),
          station_name: String(formData.get("station_name") || ""),
          is_full_tank: formData.get("is_full_tank") === "on",
          notes: String(formData.get("notes") || "")
        };

        const result = await saveOrQueue({
          kind: "fuel",
          payload,
          create: createFuelLog,
          loggedAt
        });

        form.reset();
        closeModal("modal-add-fuel");

        if (result.queued) {
          showToast(
            "Offline: catatan BBM disimpan di perangkat dan akan disinkronkan otomatis.",
            "info"
          );
          return;
        }

        await onDataChanged({ loggedAt });
        showToast("Catatan pengisian BBM berhasil disimpan.", "success");
      }
    })
  );

  return { openFuelModal };
}
