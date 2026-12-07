import { getLocalTodayIso } from "../date.js";
import { CATEGORY_KEYWORDS } from "./keywords.js";
import { findNumberAfterLabel } from "./labels.js";
import { normalizeReceiptText, parseReceiptDate } from "./text.js";

/**
 * Workshop note extraction.
 *
 * @module utils/receipt/workshop
 */

/**
 * @param {string[]} lines
 * @returns {string}
 */
function findWorkshopName(lines) {
  const line = lines.find((line) => /bengkel|ahass|motor|service|servis|garage/i.test(line));
  if (!line) return "";
  return line.replace(/\s+/g, " ").trim().slice(0, 60);
}

/**
 * @param {string} text
 * @returns {string}
 */
function findCategory(text) {
  const lower = String(text || "").toLowerCase();
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.keywords.some((keyword) => lower.includes(keyword))) return entry.category;
  }
  return "other";
}

/**
 * @param {string[]} lines
 * @returns {string}
 */
function findWorkshopTitle(lines) {
  const itemLine = lines.find((line) =>
    /oli|kampas|cvt|v-belt|roller|busi|aki|ban|rem|servis|jasa/i.test(line)
  );
  if (!itemLine) return "";
  return itemLine.replace(/\s+/g, " ").trim().slice(0, 80);
}

/**
 * Extracts the fields of a workshop note.
 *
 * @param {string} rawText
 * @param {string} [todayIso]
 * @returns {import("./types.js").ParsedWorkshopReceipt}
 */
export function parseWorkshopReceipt(rawText, todayIso = getLocalTodayIso()) {
  const text = normalizeReceiptText(rawText);
  const lines = text.split("\n");

  const totalCost = findNumberAfterLabel(lines, ["total", "jumlah", "grand total", "bayar"]);
  const odometerKm = findNumberAfterLabel(lines, ["odo", "odometer", "km"], { minValue: 100 });
  const title = findWorkshopTitle(lines);

  const fields = [totalCost, odometerKm, title].filter((value) =>
    typeof value === "string" ? value.length > 0 : value !== null && value > 0
  ).length;

  return {
    kind: "workshop",
    totalCost,
    loggedAt: parseReceiptDate(text, todayIso),
    odometerKm: odometerKm !== null && odometerKm > 0 ? odometerKm : null,
    workshopName: findWorkshopName(lines),
    title,
    category: findCategory(text),
    confidence: Math.round((fields / 3) * 100)
  };
}
