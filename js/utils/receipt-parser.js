import { getLocalTodayIso } from "./date.js";
import { detectReceiptKind } from "./receipt/keywords.js";
import { parseFuelReceipt } from "./receipt/fuel.js";
import { parseWorkshopReceipt } from "./receipt/workshop.js";

/**
 * Receipt parsing entry point. Extraction lives in `./receipt/`:
 * text/number normalization, keyword catalogs, label scanning, fuel and workshop.
 *
 * @module utils/receipt-parser
 */

export { detectReceiptKind } from "./receipt/keywords.js";
export { findDecimalAfterLabel, findNumberAfterLabel } from "./receipt/labels.js";
export { normalizeReceiptText, parseReceiptDate, parseReceiptNumber } from "./receipt/text.js";
export { parseFuelReceipt } from "./receipt/fuel.js";
export { parseWorkshopReceipt } from "./receipt/workshop.js";

/**
 * Detects the receipt kind and parses it in one step.
 *
 * @param {string} rawText
 * @param {string} [todayIso]
 * @returns {import("./receipt/types.js").ParsedFuelReceipt | import("./receipt/types.js").ParsedWorkshopReceipt | null}
 */
export function parseReceipt(rawText, todayIso = getLocalTodayIso()) {
  const kind = detectReceiptKind(rawText);
  if (kind === "fuel") return parseFuelReceipt(rawText, todayIso);
  if (kind === "workshop") return parseWorkshopReceipt(rawText, todayIso);
  return null;
}
