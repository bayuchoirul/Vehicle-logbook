import { deleteTrip } from "../../services/vehicle-service.js";
import { inferMotorType } from "../../utils/component-rules.js";
import { qs, showToast } from "../../utils/dom.js";
import { updateFuelLitersPreview } from "./modals.js";
import { bindTripTabs, updateMaintIntervalHint } from "./renderers.js";

/**
 * Form input helpers and trip-history delete binding for the dashboard.
 *
 * @module controllers/dashboard/form-bindings
 */

/**
 * @param {{
 *   ensureAdminOrToast: () => boolean,
 *   onTripDeleted: () => Promise<void>
 * }} handlers
 */
export function bindDashboardFormControls({ ensureAdminOrToast, onTripDeleted }) {
  qs("#add-vehicle-name")?.addEventListener("input", (event) => {
    const nameInput = /** @type {HTMLInputElement} */ (event.target);
    const typeSelect = /** @type {HTMLSelectElement | null} */ (qs("#add-vehicle-type"));
    if (typeSelect && nameInput.value.trim()) {
      typeSelect.value = inferMotorType(nameInput.value, "", "");
    }
  });

  qs("#fuel-brand")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    const chosen = select.options[select.selectedIndex];
    const refPrice = Number(chosen?.dataset?.price || 0);
    const priceInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-price"));
    if (priceInput && refPrice > 0) {
      priceInput.value = String(refPrice);
      updateFuelLitersPreview();
    }
  });

  qs("#fuel-total")?.addEventListener("input", updateFuelLitersPreview);
  qs("#fuel-price")?.addEventListener("input", updateFuelLitersPreview);

  document.querySelectorAll("[data-fuel-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const amount = btn.getAttribute("data-fuel-preset") || "";
      const totalInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-total"));
      if (totalInput && amount) {
        totalInput.value = amount;
        updateFuelLitersPreview();
      }
    });
  });

  qs("#maint-category")?.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    const chosen = select.options[select.selectedIndex];
    const ruleName = chosen?.dataset?.ruleName;
    const titleInput = /** @type {HTMLInputElement | null} */ (
      qs('#form-add-maint input[name="title"]')
    );
    if (titleInput && ruleName && !titleInput.value.trim()) {
      titleInput.value = ruleName;
    }
    updateMaintIntervalHint();
  });

  qs("#maint-odometer")?.addEventListener("input", updateMaintIntervalHint);
  qs("#maint-date")?.addEventListener("change", updateMaintIntervalHint);

  bindTripTabs();
  qs("#trip-history")?.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    const button = target?.closest?.("[data-trip-delete]");
    if (!button) return;

    const tripId = button.getAttribute("data-trip-delete");
    if (!tripId) return;
    if (!ensureAdminOrToast()) return;
    if (!window.confirm("Hapus perjalanan ini? Tindakan tidak bisa dibatalkan.")) return;

    void (async () => {
      try {
        await deleteTrip(tripId);
        showToast("Perjalanan dihapus.", "success");
        await onTripDeleted();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Gagal menghapus perjalanan.", "error");
      }
    })();
  });

  qs("#btn-apply-maint-interval")?.addEventListener("click", () => {
    const hintBox = /** @type {HTMLElement | null} */ (qs("#maint-interval-hint"));
    const nextDueInput = /** @type {HTMLInputElement | null} */ (qs("#maint-next-due"));
    const suggested = hintBox?.dataset?.suggestedKm;
    if (nextDueInput && suggested) {
      nextDueInput.value = suggested;
    }
  });

  qs("#pay-tax-record-expense")?.addEventListener("change", (event) => {
    const checkbox = /** @type {HTMLInputElement} */ (event.target);
    qs("#pay-tax-expense-fields")?.classList.toggle("hidden", !checkbox.checked);
  });
}
