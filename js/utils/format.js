/**
 * Formatting and numeric parsing helpers shared by every view.
 *
 * @module utils/format
 */

/**
 * @param {number} amount
 * @returns {string}
 */
export function formatIDR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num === 0) return "Rp 0";
  const rounded = Math.round(num);
  const absFormatted = Math.abs(rounded).toLocaleString("id-ID");
  return rounded < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

/**
 * @param {number} value
 * @param {number} [decimals=0]
 * @returns {string}
 */
export function formatNumber(value, decimals = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

/**
 * @param {number} liters
 * @returns {string}
 */
export function formatLiters(liters) {
  return `${formatNumber(liters, 2)} L`;
}

/**
 * Normalizes a numeric string to a plain `Number`-parseable form.
 *
 * Handles both decimal conventions so a phone keyboard that emits a comma and a
 * desktop keyboard that emits a dot produce the same value:
 * - both separators present → the last one is the decimal separator
 *   (`1.234,56` → `1234.56`, `1,234.56` → `1234.56`)
 * - one separator repeated in valid 3-digit groups → thousands separator
 *   (`1.234.567` → `1234567`, `1,2,3` → rejected)
 * - one separator once → decimal, except a dot followed by exactly three digits
 *   after a 1–3 digit integer part, which is the Indonesian thousands form
 *   (`53.000` → `53000`). Callers that accept small decimals pass a `max` to
 *   `validateNumericInput`, so a misread `3.700` fails loudly instead of saving.
 *
 * @param {string} raw
 * @returns {string | null} normalized string, or null when unparseable
 */
function normalizeNumericString(raw) {
  let text = raw.replace(/[\s\u00a0]/g, "").replace(/^rp\.?/i, "");
  if (!text) return null;

  const hasComma = text.includes(",");
  const hasDot = text.includes(".");

  if (hasComma && hasDot) {
    const lastComma = text.lastIndexOf(",");
    const lastDot = text.lastIndexOf(".");
    text =
      lastComma > lastDot
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "");
  } else if (hasComma || hasDot) {
    const sep = hasComma ? "," : ".";
    const groups = text.split(sep);

    if (groups.length > 2) {
      // Repeated separator: only a valid thousands grouping is accepted.
      const [, ...rest] = groups;
      if (!rest.every((g) => /^\d{3}$/.test(g)) || !/^\d{1,3}$/.test(groups[0])) return null;
      text = groups.join("");
    } else if (sep === "." && /^\d{1,3}$/.test(groups[0]) && /^\d{3}$/.test(groups[1])) {
      text = groups.join("");
    } else {
      text = `${groups[0]}.${groups[1]}`;
    }
  }

  return /^-?\d*\.?\d*$/.test(text) && text !== "" && text !== "." && text !== "-" ? text : null;
}

/**
 * Parses numeric form input supporting both dot and comma decimal separators.
 *
 * @param {unknown} value
 * @param {number} [fallback=NaN]
 * @returns {number}
 */
export function parseNumericInput(value, fallback = NaN) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (value === null || value === undefined) return fallback;

  const raw = String(value).trim();
  if (!raw) return fallback;

  const normalized = normalizeNumericString(raw);
  if (normalized === null) return fallback;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Validates a numeric form field and returns a message for inline display.
 *
 * `parseNumericInput` silently falls back, which hides typos: a user who types
 * `12,5o` gets `0` saved. This returns the reason instead so the dialog can show
 * it next to the field and block the save.
 *
 * @param {unknown} value raw input value
 * @param {{
 *   label: string,
 *   min?: number,
 *   allowZero?: boolean,
 *   max?: number
 * }} options
 * @returns {{ ok: boolean, value: number, error: string }}
 */
export function validateNumericInput(value, { label, min = 0, allowZero = false, max } = /** @type {any} */ ({})) {
  const name = String(label || "Nilai");
  const raw = value === null || value === undefined ? "" : String(value).trim();

  if (!raw) {
    return { ok: false, value: NaN, error: `${name} wajib diisi.` };
  }

  const parsed = parseNumericInput(raw, NaN);
  if (!Number.isFinite(parsed)) {
    return { ok: false, value: NaN, error: `${name} harus berupa angka.` };
  }
  if (parsed < 0) {
    return { ok: false, value: parsed, error: `${name} tidak boleh negatif.` };
  }
  if (!allowZero && parsed === 0) {
    return { ok: false, value: parsed, error: `${name} harus lebih dari 0.` };
  }
  if (parsed < min) {
    return { ok: false, value: parsed, error: `${name} minimal ${min}.` };
  }
  if (typeof max === "number" && parsed > max) {
    return { ok: false, value: parsed, error: `${name} maksimal ${max}.` };
  }

  return { ok: true, value: parsed, error: "" };
}

/**
 * @param {number} totalCost
 * @param {number} pricePerLiter
 * @returns {number}
 */
export function calculateLitersFromCost(totalCost, pricePerLiter) {
  const cost = Number(totalCost);
  const price = Number(pricePerLiter);
  if (!Number.isFinite(cost) || !Number.isFinite(price) || cost <= 0 || price <= 0) {
    return 0;
  }
  return Number((cost / price).toFixed(3));
}
