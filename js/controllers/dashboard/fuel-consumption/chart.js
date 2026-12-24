/**
 * Axis-based SVG line chart for the fuel efficiency trend. The plain sparkline
 * stays available for compact spots; this one adds gridlines, y-axis labels and
 * an average reference line so the numbers can be read off the chart.
 *
 * @module controllers/dashboard/fuel-consumption/chart
 */

const DEFAULT_PADDING = { top: 12, right: 12, bottom: 22, left: 34 };

/**
 * @typedef {Object} ChartPoint
 * @property {number} x
 * @property {number} y
 * @property {number} value
 */

/**
 * @typedef {Object} ChartGeometry
 * @property {number} width
 * @property {number} height
 * @property {{ top: number, right: number, bottom: number, left: number }} padding
 * @property {number} min
 * @property {number} max
 * @property {number} baseline
 * @property {ChartPoint[]} points
 * @property {string} linePath
 * @property {string} areaPath
 * @property {Array<{ value: number, y: number }>} ticks
 */

/**
 * @param {number[]} values
 * @param {{
 *   width?: number,
 *   height?: number,
 *   padding?: Partial<{ top: number, right: number, bottom: number, left: number }>
 * }} [options]
 * @returns {ChartGeometry | null}
 */
export function buildChartGeometry(values, options = {}) {
  const clean = (values || []).map(Number).filter((value) => Number.isFinite(value));
  if (!clean.length) return null;

  const width = options.width ?? 360;
  const height = options.height ?? 140;
  const padding = { ...DEFAULT_PADDING, ...(options.padding || {}) };

  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const step = clean.length > 1 ? innerWidth / (clean.length - 1) : 0;

  /** @type {ChartPoint[]} */
  const points = clean.map((value, index) => ({
    x: padding.left + index * step,
    y: padding.top + innerHeight - ((value - min) / span) * innerHeight,
    value
  }));

  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(" ");

  const baseline = padding.top + innerHeight;
  const last = points[points.length - 1];
  const first = points[0];
  const areaPath = `${linePath} L${last.x.toFixed(1)},${baseline.toFixed(1)} L${first.x.toFixed(
    1
  )},${baseline.toFixed(1)} Z`;

  const ticks = [max, (max + min) / 2, min].map((value) => ({
    value,
    y: padding.top + innerHeight - ((value - min) / span) * innerHeight
  }));

  return {
    width,
    height,
    padding,
    min,
    max,
    baseline,
    points,
    linePath,
    areaPath,
    ticks
  };
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @param {number} height
 * @param {number} top
 * @returns {number}
 */
function valueToY(value, min, max, height, top) {
  const span = max - min || 1;
  return top + height - ((value - min) / span) * height;
}

/**
 * @param {any[]} segments
 * @param {{ average?: number | null }} [options]
 * @returns {string}
 */
export function renderTrendChart(segments, options = {}) {
  const values = (segments || [])
    .map((segment) => Number(segment.km_per_liter) || 0)
    .filter((value) => value > 0);

  if (values.length < 2) {
    return `<p class="text-xs text-slate-500">Butuh minimal dua segmen full-to-full untuk melihat tren.</p>`;
  }

  const geometry = buildChartGeometry(values);
  if (!geometry) {
    return `<p class="text-xs text-slate-500">Butuh minimal dua segmen full-to-full untuk melihat tren.</p>`;
  }

  const { width, height, padding, min, max, points, linePath, areaPath, ticks } = geometry;
  const innerHeight = height - padding.top - padding.bottom;
  const last = points[points.length - 1];
  const rising = last.value >= points[0].value;
  const stroke = rising ? "#059669" : "#e11d48";

  const average = Number(options.average);
  const averageLine =
    Number.isFinite(average) && average >= min && average <= max
      ? (() => {
          const y = valueToY(average, min, max, innerHeight, padding.top);
          return `
            <line x1="${padding.left}" y1="${y.toFixed(1)}" x2="${(width - padding.right).toFixed(
              1
            )}" y2="${y.toFixed(1)}" stroke="#0f172a" stroke-width="1" stroke-dasharray="3 3" opacity="0.35" />
            <text x="${(width - padding.right).toFixed(1)}" y="${(y - 3).toFixed(
              1
            )}" text-anchor="end" class="fill-slate-500" font-size="7">avg ${average.toFixed(1)}</text>
          `;
        })()
      : "";

  const gridLines = ticks
    .map(
      (tick) => `
        <line x1="${padding.left}" y1="${tick.y.toFixed(1)}" x2="${(width - padding.right).toFixed(
          1
        )}" y2="${tick.y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" />
        <text x="${padding.left - 4}" y="${(tick.y + 2.5).toFixed(
          1
        )}" text-anchor="end" class="fill-slate-400" font-size="7">${tick.value.toFixed(1)}</text>
      `
    )
    .join("");

  const dots = points
    .map(
      (point) =>
        `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="1.8" fill="${stroke}" />`
    )
    .join("");

  return `
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" class="h-36 w-full" role="img" aria-label="Tren efisiensi BBM per segmen">
      <defs>
        <linearGradient id="fuel-trend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${stroke}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${stroke}" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${gridLines}
      <path d="${areaPath}" fill="url(#fuel-trend-fill)" stroke="none" />
      <path d="${linePath}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      ${averageLine}
      ${dots}
      <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3" fill="${stroke}" stroke="#ffffff" stroke-width="1.5" />
      <text x="${last.x.toFixed(1)}" y="${(last.y - 6).toFixed(
        1
      )}" text-anchor="end" class="fill-slate-700" font-size="8" font-weight="700">${last.value.toFixed(
        1
      )}</text>
    </svg>
  `;
}
