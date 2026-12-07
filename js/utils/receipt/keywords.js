/**
 * Keyword catalogs used to classify receipts.
 *
 * @module utils/receipt/keywords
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

export const FUEL_BRANDS = [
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

export const CATEGORY_KEYWORDS = [
  { category: "oil_change", keywords: ["oli mesin", "oli gardan", "ganti oli", "engine oil", "mpx"] },
  { category: "cvt_belt", keywords: ["cvt", "v-belt", "vbelt", "roller", "kampas ganda", "pulley"] },
  { category: "brakes", keywords: ["kampas rem", "minyak rem", "brake", "cakram", "tromol"] },
  { category: "tires", keywords: ["ban ", "tubeless", "pentil", "tire"] },
  { category: "battery", keywords: ["aki", "baterai", "battery", "kiprok", "sekring"] },
  { category: "tune_up", keywords: ["tune up", "busi", "filter udara", "injeksi", "throttle body"] }
];

/**
 * @param {string} text
 * @returns {import("./types.js").ReceiptKind}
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
