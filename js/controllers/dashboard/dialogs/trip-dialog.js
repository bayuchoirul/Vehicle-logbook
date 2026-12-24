import { createTrip } from "../../../services/vehicle-service.js";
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
import { parseNumericInput } from "../../../utils/metrics.js";
import { saveOrQueue } from "./shared.js";

/**
 * Trip dialog: records a journey from point A to point B so fuel-consumption
 * trends can be analysed per route.
 *
 * @module controllers/dashboard/dialogs/trip-dialog
 */

/**
 * @param {import("./shared.js").DashboardDialogContext} ctx
 * @param {{ openAddVehicleModal: () => void }} deps
 */
export function registerTripDialog(
  { state, getActiveVehicle, ensureAdminOrToast, onDataChanged },
  { openAddVehicleModal }
) {
  /**
   * @param {{ origin?: string, destination?: string, date?: string }} [prefill]
   */
  const openTripModal = (prefill = {}) => {
    if (!ensureAdminOrToast()) return;
    const active = getActiveVehicle();
    if (!active) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      openAddVehicleModal();
      return;
    }

    setModalError("modal-add-trip", "");
    setInputValue("#trip-date", extractIsoDate(prefill.date) || getLocalTodayIso());
    setInputValue("#trip-origin", prefill.origin || "");
    setInputValue("#trip-destination", prefill.destination || "");
    setInputValue("#trip-distance", "");
    setInputValue("#trip-odo-start", "");
    setInputValue("#trip-odo-end", "");
    setInputValue("#trip-notes", "");

    openModal("modal-add-trip");
  };

  qs("#btn-open-trip-modal")?.addEventListener("click", () => openTripModal());
  qs("#btn-open-trip-modal-secondary")?.addEventListener("click", () => openTripModal());

  qs("#form-add-trip")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-add-trip",
      buttonSelector: "#btn-submit-trip",
      fallbackError: "Gagal menyimpan perjalanan.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData, form) => {
        const startedAt = String(formData.get("started_at") || "");
        const odoStart = parseNumericInput(formData.get("odometer_start"), 0);
        const odoEnd = parseNumericInput(formData.get("odometer_end"), 0);

        // When both odometers are filled, the distance is derived from them so
        // the two numbers can never disagree.
        const derivedDistance =
          odoStart > 0 && odoEnd > odoStart ? odoEnd - odoStart : 0;
        const typedDistance = parseNumericInput(formData.get("distance_km"), 0);
        const distance = derivedDistance > 0 ? derivedDistance : typedDistance;

        const payload = {
          vehicle_id: state.activeVehicleId,
          started_at: startedAt,
          origin: String(formData.get("origin") || "").trim(),
          destination: String(formData.get("destination") || "").trim(),
          distance_km: distance,
          odometer_start: odoStart > 0 ? odoStart : null,
          odometer_end: odoEnd > 0 ? odoEnd : null,
          notes: String(formData.get("notes") || "")
        };

        const result = await saveOrQueue({
          kind: "trip",
          payload,
          create: createTrip,
          loggedAt: startedAt
        });

        form.reset();
        closeModal("modal-add-trip");

        if (result.queued) {
          showToast(
            "Offline: perjalanan disimpan di perangkat dan akan disinkronkan otomatis.",
            "info"
          );
          return;
        }

        await onDataChanged({ loggedAt: startedAt });
        showToast("Perjalanan berhasil disimpan.", "success");
      }
    })
  );

  return { openTripModal };
}
