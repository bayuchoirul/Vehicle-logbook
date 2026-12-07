import { extractIsoDate, getLocalTodayIso } from "./date.js";

/**
 * @typedef {"fuel" | "workshop" | "unknown"} ReceiptKind
 */

/**
 * @typedef {Object} ParsedFuelReceipt
 * @property {"fuel"} kind
 * @property {number | null} totalCost
 * @property {number | null} pricePerLiter
 * @property {number | null} liters
 * @property {string} loggedAt
 * @property {number | null} odometerKm
 * @property {string} stationName
 * @property {string} fuelBrand
 * @property {number} confidence
 */

/**
 * @typedef {Object} ParsedWorkshopReceipt
 * @property {"workshop"} kind
 * @property {number | null} totalCost
 * @property {string} loggedAt
 * @property {number | null} odometerKm
 * @property {string} workshopName
 * @property {string} title
 * @property {string} category
 * @property {number} confidence
 */

const FUEL_KEYWORDS = [
  "spbu",
  "pertamina",
  "pertalite",
  "pertamax",
  "pertamax turbo",
  "pertamax green",
  "dexlite",
  "pertamina dex",
  "bio solar",
  "shell",
  "v-power",
  "revvo",
  "bp ultimate",
  "liter",
  "litre",
  "nozzle",
  "pulau",
  "pompa"
];

const WORKSHOP_KEYWORDS = [
  "bengkel",
  "ahass",
  "nota",
  "servis",
  "service",
  "jasa",
  "mekanik",
  "spare part",
  "sparepart",
  "oli",
  "kampas",
  "cvt",
  "v-belt",
  "vbelt",
  "busi",
  "aki",
  "ban"
];

const FUEL_BRANDS = [
  "Pertamax Turbo",
  "Pertamax Green 95",
  "Pertamax Green",
  "Pertamax",
  "Pertalite",
  "Pertamina Dex",
  "Dexlite",
  "Bio Solar",
  "Shell V-Power Nitro+",
  "Shell V-Power Diesel",
  "Shell V-Power",
  "Shell Super",
  "BP Ultimate Diesel",
  "BP Ultimate",
  "BP 92",
  "Revvo 95",
  "Revvo 92",
  "Revvo 90"
];

const CATEGORY_KEYWORDS = [
  { category: "oil_change", keywords: ["oli mesin", "oli gardan", "ganti oli", "engine oil", "mpx"] },
  { category: "cvt_belt", keywords: ["cvt", "v-belt", "vbelt", "roller", "kampas ganda", "pulley"] },
  { category: "brakes", keywords: ["kampas rem", "minyak rem", "brake", "cakram", "tromol"] },
  { category: "tires", keywords: ["ban ", "tubeless", "pentil", "tire"] },
  { category: "battery", keywords: ["aki", "baterai", "battery", "kiprok", "sekring"] },
  { category: "tune_up", keywords: ["tune up", "busi", "filter udara", "injeksi", "throttle body"] }
];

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

/**
 * @param {string} text
 * @returns {ReceiptKind}
 */
export function detectReceiptKind(text) {
  const lower = String(text || "").toLowerCase();
  if (!lower.trim()) return "unknown";

  const fuelScore = FUEL_KEYWORDS.filter((keyword) => lower.includes(keyword)).length;
  const workshopScore = WORKSHOP_KEYWORDS.filter((keyword) => lower.includes(keyword)).length;

  if (fuelScore === 0 && workshopScore === 0) return "unknown";
  if (fuelScore >= workshopScore) return "fuel";
  return "workshop";
}

/**
 * Finds the number that follows a label on its own line or on the same line.
 * Labels are tried in order so "odo" wins over a street name containing "km".
 *
 * @param {string[]} lines
 * @param {string[]} labels
 * @param {{ minValue?: number }} [options]
 * @returns {number | null}
 */
function findNumberAfterLabel(lines, labels, { minValue = 0 } = {}) {
  for (const label of labels) {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].toLowerCase();
      if (!line.includes(label)) continue;

      const sameLine = line.replace(/[a-z/]+/g, " ");
      const sameLineNumbers = sameLine.match(/\d[\d.,]*/g);
      if (sameLineNumbers && sameLineNumbers.length) {
        const value = parseReceiptNumber(sameLineNumbers[sameLineNumbers.length - 1]);
        if (value !== null && value > minValue) return value;
      }

      const nextLine = lines[index + 1] || "";
      const nextNumbers = nextLine.match(/\d[\d.,]*/g);
      if (nextNumbers && nextNumbers.length) {
        const value = parseReceiptNumber(nextNumbers[nextNumbers.length - 1]);
        if (value !== null && value > minValue) return value;
      }
    }
  }
  return null;
}

/**
 * @param {string[]} lines
 * @param {string[]} labels
 * @param {{ minValue?: number, maxValue?: number }} [options]
 * @returns {number | null}
 */
function findDecimalAfterLabel(lines, labels, { minValue = 0, maxValue = Infinity } = {}) {
  for (const label of labels) {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].toLowerCase();
      if (!line.includes(label)) continue;

      const numbers = line.match(/\d+[.,]\d+/g);
      if (numbers && numbers.length) {
        const value = parseReceiptNumber(numbers[numbers.length - 1]);
        if (value !== null && value > minValue && value <= maxValue) return value;
      }

      const nextLine = lines[index + 1] || "";
      const nextNumbers = nextLine.match(/\d+[.,]\d+/g);
      if (nextNumbers && nextNumbers.length) {
        const value = parseReceiptNumber(nextNumbers[nextNumbers.length - 1]);
        if (value !== null && value > minValue && value <= maxValue) return value;
      }
    }
  }
  return null;
}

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
 * Extracts the fields of a fuel station receipt.
 *
 * @param {string} rawText
 * @param {string} [todayIso]
 * @returns {ParsedFuelReceipt}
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

/**
 * Extracts the fields of a workshop note.
 *
 * @param {string} rawText
 * @param {string} [todayIso]
 * @returns {ParsedWorkshopReceipt}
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

/**
 * Detects the receipt kind and parses it in one step.
 *
 * @param {string} rawText
 * @param {string} [todayIso]
 * @returns {ParsedFuelReceipt | ParsedWorkshopReceipt | null}
 */
export function parseReceipt(rawText, todayIso = getLocalTodayIso()) {
  const kind = detectReceiptKind(rawText);
  if (kind === "fuel") return parseFuelReceipt(rawText, todayIso);
  if (kind === "workshop") return parseWorkshopReceipt(rawText, todayIso);
  return null;
}
