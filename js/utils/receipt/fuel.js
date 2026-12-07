import { getLocalTodayIso } from "../date.js";
import { FUEL_BRANDS } from "./keywords.js";
import { findDecimalAfterLabel, findNumberAfterLabel } from "./labels.js";
import { normalizeReceiptText, parseReceiptDate } from "./text.js";

/**
 * Fuel station receipt extraction.
 *
 * @module utils/receipt/fuel
 */

/**
 * @param {string[]} lines
 * @returns {string}
 */
function findStationName(lines) {
  const stationLine =
    lines.find((line) => /spbu/i.test(line)) ||
    lines.find((line) => /pertamina|shell|vivo|\bbp\b/i.test(line));
  if (!stationLine) return "";
  return stationLine.replace(/\s+/g, " ").trim().slice(0, 60);
}

/**
 * @param {string} text
 * @returns {string}
 */
function findFuelBrand(text) {
  const lower = String(text || "").toLowerCase();
  const match = FUEL_BRANDS.find((brand) => lower.includes(brand.toLowerCase()));
  return match || "";
}

/**
 * Extracts the fields of a fuel station receipt.
 *
 * @param {string} rawText
 * @param {string} [todayIso]
 * @returns {import("./types.js").ParsedFuelReceipt}
 */
export function parseFuelReceipt(rawText, todayIso = getLocalTodayIso()) {
  const text = normalizeReceiptText(rawText);
  const lines = text.split("\n");

  const totalCost = findNumberAfterLabel(lines, ["total", "jumlah", "grand total", "bayar"]);
  const pricePerLiter = findNumberAfterLabel(lines, ["harga", "price", "/l", "per liter"]);
  let liters = findDecimalAfterLabel(
    lines,
    ["volume", "qty", "jumlah liter", "liter", "litre"],
    { maxValue: 200 }
  );

  if (liters === null && totalCost !== null && pricePerLiter !== null && pricePerLiter > 0) {
    liters = Number((totalCost / pricePerLiter).toFixed(3));
  }

  const odometerKm = findNumberAfterLabel(lines, ["odo", "odometer", "km"], { minValue: 100 });

  const fields = [totalCost, pricePerLiter, liters, odometerKm].filter(
    (value) => value !== null && value > 0
  ).length;

  return {
    kind: "fuel",
    totalCost,
    pricePerLiter,
    liters,
    loggedAt: parseReceiptDate(text, todayIso),
    odometerKm: odometerKm !== null && odometerKm > 0 ? odometerKm : null,
    stationName: findStationName(lines),
    fuelBrand: findFuelBrand(text),
    confidence: Math.round((fields / 4) * 100)
  };
}
