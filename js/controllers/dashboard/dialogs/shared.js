import { enqueueLog, isNetworkError, isOffline } from "../../../services/offline-queue.js";
import { qs } from "../../../utils/dom.js";
import {
  calculateLitersFromCost,
  formatLiters,
  parseNumericInput
} from "../../../utils/metrics.js";

/**
 * Shared helpers for the dashboard dialogs.
 *
 * @module controllers/dashboard/dialogs/shared
 */

/**
 * @typedef {Object} DashboardDialogContext
 * @property {import("../../../types.js").DashboardModalState} state
 * @property {() => import("../../../types.js").Vehicle | null} getActiveVehicle
 * @property {() => boolean} ensureAdminOrToast
 * @property {(created: import("../../../types.js").Vehicle) => Promise<void>} onVehicleCreated
 * @property {() => void} onVehicleUpdated
 * @property {(meta?: { loggedAt?: string }) => Promise<void>} onDataChanged
 */

/**
 * @param {import("../../../types.js").FuelPriceOption[]} fuelPrices
 * @param {string} [preferredName]
 * @returns {import("../../../types.js").FuelPriceOption | null}
 */
export function resolveDefaultFuelOption(fuelPrices, preferredName) {
  if (!fuelPrices.length) return null;
  const target = String(preferredName || "").trim().toLowerCase();
  if (target) {
    const exact = fuelPrices.find((p) => p.product_name.toLowerCase() === target);
    if (exact) return exact;
    const partial = fuelPrices.find((p) => p.product_name.toLowerCase().includes(target));
    if (partial) return partial;
  }
  return fuelPrices.find((p) => p.product_name.toLowerCase() === "pertamax") || fuelPrices[0];
}

/**
 * Saves a log to Supabase, or queues it locally when the device is offline.
 *
 * @param {{
 *   kind: "fuel" | "maintenance" | "trip",
 *   payload: Record<string, any>,
 *   create: (payload: any) => Promise<any>,
 *   loggedAt: string
 * }} params
 * @returns {Promise<{ queued: boolean }>}
 */
export async function saveOrQueue({ kind, payload, create, loggedAt }) {
  if (isOffline()) {
    enqueueLog({ kind, payload, loggedAt });
    return { queued: true };
  }

  try {
    await create(payload);
    return { queued: false };
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueLog({ kind, payload, loggedAt });
      return { queued: true };
    }
    throw err;
  }
}

export function updateFuelLitersPreview() {
  const totalInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-total"));
  const priceInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-price"));
  const previewEl = qs("#fuel-liters-preview");
  if (!previewEl) return;

  const totalCost = parseNumericInput(totalInput?.value, 0);
  const pricePerLiter = parseNumericInput(priceInput?.value, 0);
  const liters = calculateLitersFromCost(totalCost, pricePerLiter);

  if (liters > 0) {
    previewEl.textContent = formatLiters(liters);
    previewEl.classList.remove("text-slate-400");
    previewEl.classList.add("text-sky-700");
  } else {
    previewEl.textContent = "0,00 L";
    previewEl.classList.remove("text-sky-700");
    previewEl.classList.add("text-slate-400");
  }
}
