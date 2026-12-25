import { enqueueLog, isNetworkError, isOffline } from "../../../services/offline-queue.js";
import { isSchemaCacheError } from "../../../services/vehicle/shared.js";
import { qs } from "../../../utils/dom.js";
import {
  calculateLitersFromCost,
  formatLiters,
  parseNumericInput,
  validateNumericInput
} from "../../../utils/metrics.js";

/**
 * Shared helpers for the dashboard dialogs.
 *
 * @module controllers/dashboard/dialogs/shared
 */

const FIELD_ERROR_ATTR = "data-field-error";

/**
 * Shows or clears an inline validation message next to a form field.
 *
 * The message element is created on demand and inserted right after the input's
 * closest wrapper, so no per-field markup is needed in the HTML and the message
 * sits directly under the field the user must fix.
 *
 * @param {string} inputId
 * @param {string} [message] empty or omitted clears the message
 * @returns {void}
 */
export function setFieldError(inputId, message = "") {
  const input = /** @type {HTMLInputElement | null} */ (qs(`#${inputId}`));
  if (!input) return;

  const anchor = input.closest("div") || input;
  let el = anchor.parentElement?.querySelector(`[${FIELD_ERROR_ATTR}="${inputId}"]`);

  if (!message) {
    input.removeAttribute("aria-invalid");
    input.classList.remove("border-rose-400", "focus:border-rose-500");
    if (el) el.remove();
    return;
  }

  input.setAttribute("aria-invalid", "true");
  input.classList.add("border-rose-400", "focus:border-rose-500");

  if (!el) {
    el = document.createElement("p");
    el.setAttribute(FIELD_ERROR_ATTR, inputId);
    el.className = "mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400";
    anchor.after(el);
  }
  el.textContent = message;
}

/**
 * Clears every inline validation message inside a form.
 *
 * @param {HTMLFormElement | null} form
 * @returns {void}
 */
export function clearFieldErrors(form) {
  if (!form) return;
  for (const el of form.querySelectorAll(`[${FIELD_ERROR_ATTR}]`)) {
    const id = el.getAttribute(FIELD_ERROR_ATTR) || "";
    if (id) setFieldError(id, "");
    else el.remove();
  }
}

/**
 * Validates several numeric fields at once and renders each message inline.
 *
 * @param {Array<{ id: string, label: string, min?: number, allowZero?: boolean, max?: number }>} specs
 * @returns {{ ok: boolean, values: Record<string, number>, firstError: string }}
 */
export function validateNumericFields(specs) {
  /** @type {Record<string, number>} */
  const values = {};
  let firstError = "";

  for (const spec of specs) {
    const input = /** @type {HTMLInputElement | null} */ (qs(`#${spec.id}`));
    const result = validateNumericInput(input?.value, spec);
    setFieldError(spec.id, result.error);
    values[spec.id] = result.value;
    if (!result.ok && !firstError) firstError = result.error;
  }

  return { ok: !firstError, values, firstError };
}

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
 * Saves a log to Supabase, or queues it locally when the device is offline or
 * when PostgREST cannot see the table yet (PGRST205 stale schema cache).
 *
 * Queueing on a schema-cache error keeps the feature usable: the entry is kept
 * on the device and flushed by the offline sync once the cache is reloaded,
 * instead of failing the dialog with an error the user cannot act on.
 *
 * @param {{
 *   kind: "fuel" | "maintenance" | "trip",
 *   payload: Record<string, any>,
 *   create: (payload: any) => Promise<any>,
 *   loggedAt: string
 * }} params
 * @returns {Promise<{ queued: boolean, reason?: "offline" | "schema-cache" }>}
 */
export async function saveOrQueue({ kind, payload, create, loggedAt }) {
  if (isOffline()) {
    enqueueLog({ kind, payload, loggedAt });
    return { queued: true, reason: "offline" };
  }

  try {
    await create(payload);
    return { queued: false };
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueLog({ kind, payload, loggedAt });
      return { queued: true, reason: "offline" };
    }

    if (isSchemaCacheError(/** @type {any} */ (err)?.cause ?? err)) {
      enqueueLog({ kind, payload, loggedAt });
      return { queued: true, reason: "schema-cache" };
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
