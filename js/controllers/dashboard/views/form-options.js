import {
  BADGE_LABELS_ID,
  mapRuleToCategoryKey
} from "../../../utils/component-rules.js";
import { addMonthsToIsoDate, formatDateID, getLocalTodayIso } from "../../../utils/date.js";
import { escapeHtml, qs } from "../../../utils/dom.js";
import {
  DEFAULT_SERVICE_INTERVALS_KM,
  MAINTENANCE_CATEGORIES,
  formatNumber,
  parseNumericInput
} from "../../../utils/metrics.js";

/**
 * Form option lists and interval hints for the fuel/maintenance dialogs.
 *
 * @module controllers/dashboard/views/form-options
 */

/**
 * Renders grouped fuel product <option> elements inside a <select>.
 *
 * @param {HTMLSelectElement | null} selectEl
 * @param {import("../../../types.js").FuelPriceOption[]} fuelPrices
 * @param {string} [selectedProductName]
 */
export function renderFuelSelectOptions(selectEl, fuelPrices, selectedProductName) {
  if (!selectEl) return;

  if (!fuelPrices.length) {
    selectEl.innerHTML = `<option value="Pertamax">Pertamax</option>`;
    return;
  }

  /** @type {Map<string, import("../../../types.js").FuelPriceOption[]>} */
  const grouped = new Map();
  for (const item of fuelPrices) {
    const list = grouped.get(item.brand) || [];
    list.push(item);
    grouped.set(item.brand, list);
  }

  const targetLower = String(selectedProductName || "").trim().toLowerCase();
  let hasSelection = false;

  selectEl.innerHTML = [...grouped.entries()]
    .map(([brand, items]) => {
      const optionsHtml = items
        .map((item) => {
          const isSelected = !hasSelection && item.product_name.toLowerCase() === targetLower;
          if (isSelected) hasSelection = true;
          const specTag = item.spec_label ? ` (${item.spec_label})` : "";
          return `<option value="${escapeHtml(item.product_name)}" data-price="${
            item.price_per_liter
          }" ${isSelected ? "selected" : ""}>${escapeHtml(item.product_name)}${escapeHtml(
            specTag
          )}</option>`;
        })
        .join("");
      return `<optgroup label="${escapeHtml(brand)}">${optionsHtml}</optgroup>`;
    })
    .join("");
}

/**
 * Populates the maintenance modal category dropdown using rules matching the active vehicle type.
 *
 * @param {import("../../../types.js").VehicleComponentRule[]} applicableRules
 * @param {string} [preselectedRuleId]
 */
export function renderMaintCategoryOptions(applicableRules, preselectedRuleId) {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#maint-category"));
  if (!select) return;

  if (!applicableRules.length) {
    select.innerHTML = Object.entries(MAINTENANCE_CATEGORIES)
      .map(([val, label]) => `<option value="${escapeHtml(val)}">${escapeHtml(label)}</option>`)
      .join("");
    return;
  }

  /** @type {Map<string, import("../../../types.js").VehicleComponentRule[]>} */
  const byBadge = new Map();
  for (const rule of applicableRules) {
    const list = byBadge.get(rule.badge_label) || [];
    list.push(rule);
    byBadge.set(rule.badge_label, list);
  }

  select.innerHTML = [...byBadge.entries()]
    .map(([badge, rules]) => {
      const groupLabel = BADGE_LABELS_ID[badge] || badge;
      const optionsHtml = rules
        .map((r) => {
          const catKey = mapRuleToCategoryKey(r.badge_label, r.category_name);
          const maxKm = Number(r.default_max_km ?? r.interval_km ?? 0);
          const interval = maxKm > 0 ? maxKm : DEFAULT_SERVICE_INTERVALS_KM[catKey] ?? "";
          const months = Number(r.default_max_months ?? r.interval_months ?? 0);
          const isSelected = preselectedRuleId && r.id === preselectedRuleId ? "selected" : "";
          return `<option value="${escapeHtml(catKey)}" data-rule-id="${escapeHtml(
            r.id
          )}" data-rule-name="${escapeHtml(r.category_name)}" data-interval="${escapeHtml(
            String(interval)
          )}" data-months="${escapeHtml(String(months || ""))}" ${isSelected}>${escapeHtml(
            r.category_name
          )}</option>`;
        })
        .join("");
      return `<optgroup label="${escapeHtml(groupLabel)}">${optionsHtml}</optgroup>`;
    })
    .join("");
}

/**
 * Updates the maintenance modal next-due suggestion banner.
 */
export function updateMaintIntervalHint() {
  const categorySelect = /** @type {HTMLSelectElement | null} */ (qs("#maint-category"));
  const odoInput = /** @type {HTMLInputElement | null} */ (qs("#maint-odometer"));
  const dateInput = /** @type {HTMLInputElement | null} */ (qs("#maint-date"));
  const hintBox = /** @type {HTMLElement | null} */ (qs("#maint-interval-hint"));
  const labelEl = qs("#maint-interval-label");
  if (!categorySelect || !hintBox || !labelEl) return;

  const chosenOption = categorySelect.options[categorySelect.selectedIndex];
  const ruleInterval = Number(chosenOption?.dataset?.interval || 0);
  const ruleMonths = Number(chosenOption?.dataset?.months || 0);
  const interval =
    ruleInterval > 0 ? ruleInterval : DEFAULT_SERVICE_INTERVALS_KM[categorySelect.value];
  const baseOdo = parseNumericInput(odoInput?.value, 0);
  const baseDate = String(dateInput?.value || getLocalTodayIso());

  if ((!interval && !ruleMonths) || !Number.isFinite(baseOdo) || baseOdo < 0) {
    hintBox.classList.add("hidden");
    hintBox.classList.remove("flex");
    return;
  }

  /** @type {string[]} */
  const parts = [];
  if (interval > 0) {
    const targetKm = Math.round(baseOdo + interval);
    parts.push(`+${formatNumber(interval, 0)} km (Target: ${formatNumber(targetKm, 0)} km)`);
    hintBox.dataset.suggestedKm = String(targetKm);
  } else {
    delete hintBox.dataset.suggestedKm;
  }

  if (ruleMonths > 0) {
    const nextDate = addMonthsToIsoDate(baseDate, ruleMonths);
    parts.push(`${ruleMonths} bln (${formatDateID(nextDate)})`);
  }

  labelEl.textContent = `Saran: ${parts.join(" atau ")}`;
  hintBox.classList.remove("hidden");
  hintBox.classList.add("flex");
}
