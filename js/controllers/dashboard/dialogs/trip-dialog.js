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
import { formatNumber } from "../../../utils/format.js";
import { parseNumericInput } from "../../../utils/metrics.js";
import { deriveTripDistance } from "../../../utils/trip-analytics.js";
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
  const distanceInput = /** @type {HTMLInputElement | null} */ (qs("#trip-distance"));
  const odoStartInput = /** @type {HTMLInputElement | null} */ (qs("#trip-odo-start"));
  const odoEndInput = /** @type {HTMLInputElement | null} */ (qs("#trip-odo-end"));
  const distanceHint = qs("#trip-distance-hint");
  const DEFAULT_DISTANCE_HINT =
    "Isi odometer awal & akhir untuk menghitung jarak otomatis.";

  /**
   * @param {string} message
   * @param {"muted" | "error"} [tone]
   */
  const setDistanceHint = (message, tone = "muted") => {
    if (!distanceHint) return;
    distanceHint.textContent = message;
    const isError = tone === "error";
    distanceHint.classList.toggle("text-rose-600", isError);
    distanceHint.classList.toggle("dark:text-rose-400", isError);
    distanceHint.classList.toggle("text-slate-500", !isError);
    distanceHint.classList.toggle("dark:text-slate-400", !isError);
  };

  /**
   * Keeps the distance field in sync with the odometer inputs while typing.
   * When both odometers are valid the field is filled and locked, so the saved
   * distance always matches the odometer readings.
   */
  const syncTripDistance = () => {
    if (!distanceInput) return;
    const { distanceKm, error } = deriveTripDistance(
      odoStartInput?.value,
      odoEndInput?.value
    );

    if (distanceKm !== null) {
      distanceInput.value = String(distanceKm);
      distanceInput.readOnly = true;
      distanceInput.classList.add("bg-slate-100", "dark:bg-slate-800/60");
      setDistanceHint(
        `Dihitung otomatis dari odometer: ${formatNumber(distanceKm, 1)} km.`
      );
      return;
    }

    const wasAutoFilled = distanceInput.readOnly;
    distanceInput.readOnly = false;
    distanceInput.classList.remove("bg-slate-100", "dark:bg-slate-800/60");
    if (wasAutoFilled) distanceInput.value = "";
    setDistanceHint(error || DEFAULT_DISTANCE_HINT, error ? "error" : "muted");
  };

  odoStartInput?.addEventListener("input", syncTripDistance);
  odoEndInput?.addEventListener("input", syncTripDistance);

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
    syncTripDistance();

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
        const derived = deriveTripDistance(
          odoStart > 0 ? odoStart : null,
          odoEnd > 0 ? odoEnd : null
        );
        if (derived.error) throw new Error(derived.error);
        const typedDistance = parseNumericInput(formData.get("distance_km"), 0);
        const distance = derived.distanceKm ?? typedDistance;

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
            result.reason === "schema-cache"
              ? "Perjalanan disimpan di perangkat. Tabel belum terdaftar di cache PostgREST; jalankan NOTIFY pgrst, 'reload schema'; lalu sinkronkan."
              : "Offline: perjalanan disimpan di perangkat dan akan disinkronkan otomatis.",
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
