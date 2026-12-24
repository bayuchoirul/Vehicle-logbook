import { qs, showToast } from "../../utils/dom.js";
import { getLocalTodayIso } from "../../utils/date.js";
import { formatIDR } from "../../utils/format.js";
import { parseFuelReceipt, parseWorkshopReceipt } from "../../utils/receipt-parser.js";
import { recognizeReceiptImage } from "../../services/ocr-service.js";

/**
 * @param {string} selector
 * @param {string} message
 * @param {"info" | "success" | "error"} [tone="info"]
 */
function setScanStatus(selector, message, tone = "info") {
  const el = qs(selector);
  if (!el) return;

  el.textContent = message;
  el.classList.remove(
    "hidden",
    "text-slate-500",
    "text-emerald-700",
    "text-rose-700",
    "dark:text-slate-400",
    "dark:text-emerald-400",
    "dark:text-rose-400"
  );
  el.classList.add(
    tone === "success"
      ? "text-emerald-700"
      : tone === "error"
        ? "text-rose-700"
        : "text-slate-500"
  );
  el.classList.add(
    tone === "success"
      ? "dark:text-emerald-400"
      : tone === "error"
        ? "dark:text-rose-400"
        : "dark:text-slate-400"
  );
}

/**
 * @param {string} selector
 * @param {string | number | null | undefined} value
 */
function setFieldValue(selector, value) {
  const el = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (qs(selector));
  if (!el || value === null || value === undefined || value === "") return;
  el.value = String(value);
}

/**
 * @param {string} productName
 */
function selectFuelBrand(productName) {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#fuel-brand"));
  if (!select || !productName) return;

  const target = productName.toLowerCase();
  const option = [...select.options].find(
    (item) => item.value.toLowerCase() === target || item.value.toLowerCase().includes(target)
  );
  if (option) select.value = option.value;
}

/**
 * @param {string} text
 * @param {string} statusSelector
 */
function applyFuelReceipt(text, statusSelector) {
  const parsed = parseFuelReceipt(text, getLocalTodayIso());

  setFieldValue("#fuel-total", parsed.totalCost);
  setFieldValue("#fuel-price", parsed.pricePerLiter);
  setFieldValue("#fuel-date", parsed.loggedAt);
  setFieldValue("#fuel-odometer", parsed.odometerKm);
  setFieldValue("#fuel-station", parsed.stationName);
  selectFuelBrand(parsed.fuelBrand);

  qs("#fuel-total")?.dispatchEvent(new Event("input", { bubbles: true }));

  const filled = [parsed.totalCost, parsed.pricePerLiter, parsed.liters].filter(
    (value) => value !== null && value > 0
  ).length;

  if (!filled) {
    setScanStatus(statusSelector, "Struk terbaca tetapi nominal tidak dikenali. Isi manual.", "error");
    return;
  }

  setScanStatus(
    statusSelector,
    `Terbaca ${filled} dari 3 nominal (keyakinan ${parsed.confidence}%). Periksa sebelum simpan.`,
    "success"
  );
}

/**
 * @param {string} text
 * @param {string} statusSelector
 */
function applyWorkshopReceipt(text, statusSelector) {
  const parsed = parseWorkshopReceipt(text, getLocalTodayIso());

  setFieldValue('#form-add-maint input[name="total_cost"]', parsed.totalCost);
  setFieldValue("#maint-date", parsed.loggedAt);
  setFieldValue("#maint-odometer", parsed.odometerKm);
  setFieldValue("#maint-workshop", parsed.workshopName);
  setFieldValue("#maint-category", parsed.category);
  setFieldValue('#form-add-maint input[name="title"]', parsed.title);

  if (parsed.totalCost === null) {
    setScanStatus(statusSelector, "Nota terbaca tetapi total biaya tidak dikenali. Isi manual.", "error");
    return;
  }

  setScanStatus(
    statusSelector,
    `Total ${formatIDR(parsed.totalCost)} • kategori ${parsed.category} (keyakinan ${parsed.confidence}%).`,
    "success"
  );
}

/**
 * Wires the "Scan Struk" buttons inside the fuel and maintenance modals.
 *
 * @param {{ isAdmin: () => boolean }} ctx
 */
export function bindReceiptScanner({ isAdmin }) {
  /**
   * @param {{
   *   buttonSelector: string,
   *   inputSelector: string,
   *   statusSelector: string,
   *   apply: (text: string, statusSelector: string) => void
   * }} config
   */
  const bind = ({ buttonSelector, inputSelector, statusSelector, apply }) => {
    const button = qs(buttonSelector);
    const input = /** @type {HTMLInputElement | null} */ (qs(inputSelector));
    if (!button || !input) return;

    button.addEventListener("click", () => {
      if (!isAdmin()) {
        showToast("Hanya admin yang dapat mencatat data.", "info");
        return;
      }
      input.value = "";
      input.click();
    });

    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;

      button.setAttribute("disabled", "disabled");
      setScanStatus(statusSelector, "Membaca struk... 0%", "info");

      try {
        const text = await recognizeReceiptImage(file, {
          onProgress: (progress, status) => {
            setScanStatus(statusSelector, `Membaca struk... ${progress}% ${status}`.trim(), "info");
          }
        });
        apply(text, statusSelector);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Gagal membaca struk.";
        setScanStatus(statusSelector, message, "error");
        showToast(message, "error");
      } finally {
        button.removeAttribute("disabled");
        input.value = "";
      }
    });
  };

  bind({
    buttonSelector: "#btn-scan-fuel-receipt",
    inputSelector: "#fuel-receipt-file",
    statusSelector: "#fuel-scan-status",
    apply: applyFuelReceipt
  });

  bind({
    buttonSelector: "#btn-scan-maint-receipt",
    inputSelector: "#maint-receipt-file",
    statusSelector: "#maint-scan-status",
    apply: applyWorkshopReceipt
  });
}
