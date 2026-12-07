/**
 * Sparkline geometry and markup for the efficiency trend.
 *
 * @module controllers/dashboard/fuel-consumption/sparkline
 */

/**
 * @param {number[]} values
 * @param {number} width
 * @param {number} height
 * @returns {string}
 */
export function buildSparklinePath(values, width = 320, height = 64) {
  if (!values.length) return "";

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;

  return values
    .map((value, index) => {
      const x = index * step;
      const y = height - ((value - min) / span) * (height - 8) - 4;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

/**
 * @param {any[]} segments
 * @returns {string}
 */
export function renderSparkline(segments) {
  const values = segments.map((seg) => Number(seg.km_per_liter) || 0).filter((v) => v > 0);
  if (values.length < 2) {
    return `<p class="text-xs text-slate-500">Butuh minimal dua segmen full-to-full untuk melihat tren.</p>`;
  }

  const path = buildSparklinePath(values);
  const last = values[values.length - 1];
  const first = values[0];
  const rising = last >= first;
  const stroke = rising ? "#059669" : "#e11d48";

  return `
    <svg viewBox="0 0 320 64" preserveAspectRatio="none" class="h-16 w-full" role="img" aria-label="Tren efisiensi BBM">
      <path d="${path}" fill="none" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `;
}
