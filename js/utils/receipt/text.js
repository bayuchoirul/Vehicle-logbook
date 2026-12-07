import { extractIsoDate, getLocalTodayIso } from "../date.js";

/**
 * Text and number normalization for OCR output.
 *
 * @module utils/receipt/text
 */

const MONTHS_ID = {
  jan: 1,
  feb: 2,
  peb: 2,
  mar: 3,
  apr: 4,
  mei: 5,
  may: 5,
  jun: 6,
  jul: 7,
  agu: 8,
  aug: 8,
  ags: 8,
  sep: 9,
  okt: 10,
  oct: 10,
  nov: 11,
  des: 12,
  dec: 12
};

/**
 * Collapses OCR whitespace and strips characters that break line matching.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeReceiptText(raw) {
  return String(raw ?? "")
    .replace(/\r/g, "\n")
    .replace(/[|]/g, " ")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Parses an Indonesian formatted number ("35.000", "2,21", "Rp 35.000,00").
 *
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseReceiptNumber(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;

  let text = String(raw ?? "").trim();
  if (!text) return null;

  text = text.replace(/[^\d.,-]/g, "");
  if (!text) return null;

  const negative = text.startsWith("-");
  text = text.replace(/-/g, "");
  if (!text) return null;

  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  /** @type {string} */
  let normalized;

  if (lastComma >= 0 && lastDot >= 0) {
    normalized =
      lastComma > lastDot
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const isThousands = /^\d{1,3}(,\d{3})+$/.test(text);
    normalized = isThousands ? text.replace(/,/g, "") : text.replace(",", ".");
  } else if (lastDot >= 0) {
    const isThousands = /^\d{1,3}(\.\d{3})+$/.test(text);
    normalized = isThousands ? text.replace(/\./g, "") : text;
  } else {
    normalized = text;
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

/**
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @returns {string}
 */
function toIsoDate(year, month, day) {
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return "";
  if (month < 1 || month > 12 || day < 1 || day > 31) return "";
  const fullYear = year < 100 ? 2000 + year : year;
  return `${String(fullYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(
    day
  ).padStart(2, "0")}`;
}

/**
 * Reads the first recognizable date on a receipt.
 *
 * @param {string} text
 * @param {string} [todayIso]
 * @returns {string}
 */
export function parseReceiptDate(text, todayIso = getLocalTodayIso()) {
  const source = String(text || "");

  const isoMatch = source.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (isoMatch) {
    return toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const dmyMatch = source.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (dmyMatch) {
    return toIsoDate(Number(dmyMatch[3]), Number(dmyMatch[2]), Number(dmyMatch[1]));
  }

  const namedMatch = source.match(/\b(\d{1,2})\s+([A-Za-z]{3,})\s+(20\d{2})\b/);
  if (namedMatch) {
    const month = MONTHS_ID[namedMatch[2].slice(0, 3).toLowerCase()];
    if (month) return toIsoDate(Number(namedMatch[3]), month, Number(namedMatch[1]));
  }

  return extractIsoDate(todayIso) || getLocalTodayIso();
}
