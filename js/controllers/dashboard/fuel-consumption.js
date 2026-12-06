import { formatDateID, getLocalTodayIso } from "../../utils/date.js";
import { escapeHtml, qs } from "../../utils/dom.js";
import { formatIDR, formatLiters, formatNumber } from "../../utils/metrics.js";

const ENDPOINT = "/api/fuel-consumption";
const CACHE_PREFIX = "vehicle_logbook_fuel_analysis_v1:";
const MAX_SEGMENTS_SHOWN = 8;

const LEVEL_STYLE = {
  good: { pill: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500" },
  info: { pill: "bg-sky-100 text-sky-700", dot: "bg-sky-500" },
  warning: { pill: "bg-amber-100 text-amber-800", dot: "bg-amber-500" },
  critical: { pill: "bg-rose-100 text-rose-700", dot: "bg-rose-500" }
};

const CONFIDENCE_LABEL = {
  high: "Akurasi tinggi",
  medium: "Akurasi sedang",
  low: "Akurasi rendah",
  none: "Belum ada data"
};

/**
 * Stable cache key so a changed log set invalidates the stored analysis.
 *
 * @param {string} vehicleId
 * @param {import("../../types.js").FuelLog[]} fuelLogs
 * @returns {string}
 */
export function buildCacheKey(vehicleId, fuelLogs = []) {
  const signature = fuelLogs
    .map((log) => `${log.id}:${log.odometer_km}:${log.liters}:${log.total_cost}`)
    .sort()
    .join("|");
  let hash = 0;
  for (let i = 0; i < signature.length; i += 1) {
    hash = (hash * 31 + signature.charCodeAt(i)) | 0;
  }
  return `${CACHE_PREFIX}${vehicleId}:${fuelLogs.length}:${hash}`;
}

/**
 * @param {string} key
 * @returns {any | null}
 */
function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {any} value
 */
function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Cache penuh atau diblokir: analisis tetap tampil dari respons jaringan.
  }
}

/**
 * Requests the Python analytics endpoint.
 *
 * @param {{
 *   vehicle: import("../../types.js").Vehicle | null,
 *   fuelLogs: import("../../types.js").FuelLog[],
 *   today?: string
 * }} params
 * @returns {Promise<any>}
 */
export async function requestFuelConsumption({ vehicle, fuelLogs, today = getLocalTodayIso() }) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fuelLogs, vehicle, today })
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status}${detail ? `: ${detail.slice(0, 120)}` : ""}`);
  }

  return response.json();
}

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
function renderSparkline(segments) {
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

/**
 * @param {string} label
 * @param {string} value
 * @param {string} [hint]
 * @returns {string}
 */
function statTile(label, value, hint = "") {
  return `
    <div class="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
      <p class="text-[10px] font-semibold uppercase tracking-wide text-slate-500">${escapeHtml(label)}</p>
      <p class="mt-0.5 text-base font-bold text-slate-900 tabular-nums break-words">${escapeHtml(value)}</p>
      ${hint ? `<p class="mt-0.5 text-[10px] text-slate-500">${escapeHtml(hint)}</p>` : ""}
    </div>
  `;
}

/**
 * @param {any[]} monthly
 * @returns {string}
 */
function renderMonthlyBars(monthly) {
  if (!monthly.length) {
    return `<p class="text-xs text-slate-500">Belum ada data bulanan.</p>`;
  }

  const maxCost = Math.max(...monthly.map((row) => Number(row.cost) || 0), 1);

  return monthly
    .slice(-6)
    .map((row) => {
      const pct = Math.max(3, Math.round(((Number(row.cost) || 0) / maxCost) * 100));
      return `
        <div class="flex items-center gap-2">
          <span class="w-14 shrink-0 text-[10px] font-semibold text-slate-500">${escapeHtml(row.label)}</span>
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/80">
            <div class="h-full rounded-full bg-sky-500" style="width: ${pct}%"></div>
          </div>
          <span class="w-20 shrink-0 text-right text-[10px] font-semibold text-slate-700 tabular-nums">${escapeHtml(
            formatIDR(row.cost)
          )}</span>
        </div>
      `;
    })
    .join("");
}

/**
 * @param {any[]} brands
 * @returns {string}
 */
function renderBrands(brands) {
  if (!brands.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen per merek BBM.</p>`;
  }

  return brands
    .map(
      (row) => `
      <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
        <div class="min-w-0">
          <p class="truncate text-xs font-semibold text-slate-800">${escapeHtml(row.brand)}</p>
          <p class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(
            formatLiters(row.liters)
          )} • ${row.segments} segmen</p>
        </div>
        <span class="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 tabular-nums">
          ${row.km_per_liter === null ? "—" : `${formatNumber(row.km_per_liter, 2)} km/L`}
        </span>
      </div>
    `
    )
    .join("");
}

/**
 * @param {any[]} insights
 * @returns {string}
 */
function renderInsights(insights) {
  if (!insights.length) {
    return `<p class="text-xs text-slate-500">Belum ada temuan.</p>`;
  }

  return insights
    .map((item) => {
      const style = LEVEL_STYLE[item.level] || LEVEL_STYLE.info;
      return `
        <li class="flex items-start gap-2">
          <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}"></span>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-slate-800 break-words">${escapeHtml(item.title)}</p>
            <p class="text-[11px] text-slate-500 break-words">${escapeHtml(item.detail)}</p>
          </div>
        </li>
      `;
    })
    .join("");
}

/**
 * @param {any[]} segments
 * @returns {string}
 */
function renderSegments(segments) {
  if (!segments.length) {
    return `<p class="text-xs text-slate-500">Belum ada segmen full-to-full yang bisa dihitung.</p>`;
  }

  const rows = segments
    .slice(-MAX_SEGMENTS_SHOWN)
    .reverse()
    .map(
      (seg) => `
      <tr class="border-b border-slate-100 last:border-0">
        <td class="py-2 pr-2 text-[11px] text-slate-600 tabular-nums whitespace-nowrap">${escapeHtml(
          formatDateID(seg.end_date)
        )}</td>
        <td class="py-2 pr-2 text-right text-[11px] text-slate-700 tabular-nums">${escapeHtml(
          formatNumber(seg.distance_km, 0)
        )}</td>
        <td class="py-2 pr-2 text-right text-[11px] text-slate-700 tabular-nums">${escapeHtml(
          formatNumber(seg.liters, 2)
        )}</td>
        <td class="py-2 pr-2 text-right text-[11px] font-bold text-sky-700 tabular-nums">${escapeHtml(
          formatNumber(seg.km_per_liter, 2)
        )}</td>
        <td class="py-2 text-right text-[11px] text-slate-700 tabular-nums">${escapeHtml(
          formatIDR(seg.cost_per_km)
        )}</td>
      </tr>
    `
    )
    .join("");

  return `
    <div class="overflow-x-auto">
      <table class="w-full min-w-[420px] border-collapse text-left">
        <thead>
          <tr class="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
            <th class="py-1.5 pr-2 font-semibold">Tanggal</th>
            <th class="py-1.5 pr-2 text-right font-semibold">Km</th>
            <th class="py-1.5 pr-2 text-right font-semibold">Liter</th>
            <th class="py-1.5 pr-2 text-right font-semibold">km/L</th>
            <th class="py-1.5 text-right font-semibold">Rp/km</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

/**
 * Renders the whole analysis body.
 *
 * @param {any} report
 * @returns {string}
 */
export function renderFuelConsumptionBody(report) {
  const efficiency = report.efficiency || {};
  const cost = report.cost || {};
  const summary = report.summary || {};
  const trend = report.trend || {};
  const projection = report.projection || {};

  const kmPerLiter = efficiency.km_per_liter;
  const hasData = efficiency.sample_segments > 0;

  const trendLabel =
    trend.direction === "improving"
      ? "Membaik"
      : trend.direction === "declining"
        ? "Menurun"
        : trend.direction === "stable"
          ? "Stabil"
          : "Data kurang";

  const trendClass =
    trend.direction === "improving"
      ? "text-emerald-700"
      : trend.direction === "declining"
        ? "text-rose-700"
        : "text-slate-600";

  return `
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl bg-gradient-to-br from-sky-600 to-indigo-700 p-4 text-white lg:col-span-1">
        <p class="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-100/80">Efisiensi Rata-Rata</p>
        <p class="mt-1 text-3xl font-bold tabular-nums break-words">
          ${hasData ? escapeHtml(formatNumber(kmPerLiter, 2)) : "—"}
          <span class="text-sm font-semibold text-sky-100/90">km/L</span>
        </p>
        <p class="mt-1 text-[11px] text-sky-100/80 tabular-nums">
          ${hasData ? `${escapeHtml(formatNumber(efficiency.liters_per_100km, 2))} L/100 km` : "Butuh dua full tank"}
        </p>
        <div class="mt-3 flex flex-wrap gap-1.5 text-[10px] font-semibold">
          <span class="rounded-full bg-white/15 px-2 py-0.5 ring-1 ring-white/20">${escapeHtml(
            CONFIDENCE_LABEL[efficiency.confidence] || "—"
          )}</span>
          <span class="rounded-full bg-white/15 px-2 py-0.5 ring-1 ring-white/20">${escapeHtml(
            `${efficiency.sample_segments || 0} segmen`
          )}</span>
        </div>
        <div class="mt-3 border-t border-white/20 pt-2 text-[11px]">
          <p class="text-sky-100/80">Tren efisiensi</p>
          <p class="font-bold">${escapeHtml(trendLabel)}${
            trend.change_pct !== null && trend.change_pct !== undefined
              ? ` (${trend.change_pct > 0 ? "+" : ""}${escapeHtml(formatNumber(trend.change_pct, 1))}%)`
              : ""
          }</p>
        </div>
      </div>

      <div class="lg:col-span-2">
        <div class="rounded-xl border border-slate-200 bg-white p-3">
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-semibold text-slate-600">Tren km/L per Segmen</p>
            <span class="text-[10px] font-semibold ${trendClass}">${escapeHtml(trendLabel)}</span>
          </div>
          <div class="mt-1">${renderSparkline(report.segments || [])}</div>
        </div>

        <div class="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          ${statTile("Rp / km", cost.cost_per_km === null ? "—" : formatIDR(cost.cost_per_km))}
          ${statTile("Rp / 100 km", cost.cost_per_100km === null ? "—" : formatIDR(cost.cost_per_100km))}
          ${statTile("Total Liter", formatLiters(summary.total_liters))}
          ${statTile("Total Isi", `${summary.fills || 0}x`, `${summary.full_tank_fills || 0} full tank`)}
        </div>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Pengeluaran Bulanan</p>
        <div class="mt-2 space-y-1.5">${renderMonthlyBars(report.monthly || [])}</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Efisiensi per Merek BBM</p>
        <div class="mt-2 space-y-1.5">${renderBrands(report.brands || [])}</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Temuan Otomatis</p>
        <ul class="mt-2 space-y-2">${renderInsights(report.insights || [])}</ul>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-white p-3 lg:col-span-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-[11px] font-semibold text-slate-600">Segmen Full-to-Full Terakhir</p>
          <span class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(
            `${(report.segments || []).length} segmen`
          )}</span>
        </div>
        <div class="mt-2">${renderSegments(report.segments || [])}</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3">
        <p class="text-[11px] font-semibold text-slate-600">Proyeksi</p>
        <dl class="mt-2 space-y-1.5 text-[11px]">
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Jarak per tangki</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.estimated_range_km === null
                ? "—"
                : `${escapeHtml(formatNumber(projection.estimated_range_km, 0))} km`
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Biaya per bulan</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.avg_monthly_cost === null ? "—" : escapeHtml(formatIDR(projection.avg_monthly_cost))
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Estimasi per tahun</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              projection.estimated_yearly_cost === null
                ? "—"
                : escapeHtml(formatIDR(projection.estimated_yearly_cost))
            }</dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-slate-500">Harga rata-rata</dt>
            <dd class="font-bold text-slate-900 tabular-nums">${
              summary.avg_price_per_liter === null
                ? "—"
                : `${escapeHtml(formatIDR(summary.avg_price_per_liter))}/L`
            }</dd>
          </div>
        </dl>
      </div>
    </div>
  `;
}

/**
 * @param {string} message
 * @param {boolean} [isError=false]
 * @returns {string}
 */
function renderNotice(message, isError = false) {
  const tone = isError
    ? "border-amber-200 bg-amber-50 text-amber-800"
    : "border-slate-200 bg-slate-50 text-slate-600";
  return `<div class="rounded-xl border ${tone} px-3.5 py-3 text-xs">${escapeHtml(message)}</div>`;
}

/**
 * @param {string} text
 * @param {"ok" | "warn" | "error" | "idle"} tone
 */
function setStatus(text, tone) {
  const el = qs("#fuel-consumption-status");
  if (!el) return;

  const tones = {
    ok: "bg-emerald-100 text-emerald-700",
    warn: "bg-amber-100 text-amber-800",
    error: "bg-rose-100 text-rose-700",
    idle: "bg-slate-100 text-slate-600"
  };
  el.className = `rounded-full px-2 py-0.5 text-[10px] font-semibold ${tones[tone]}`;
  el.textContent = text;
}

/**
 * Loads and renders the Python fuel analysis for the active vehicle.
 *
 * @param {{
 *   vehicle: import("../../types.js").Vehicle | null,
 *   fuelLogs: import("../../types.js").FuelLog[],
 *   force?: boolean
 * }} params
 * @returns {Promise<void>}
 */
export async function renderFuelConsumptionSection({ vehicle, fuelLogs, force = false }) {
  const body = qs("#fuel-consumption-body");
  const subtitle = qs("#fuel-consumption-subtitle");
  if (!body) return;

  if (!vehicle) {
    setStatus("tanpa kendaraan", "idle");
    body.innerHTML = renderNotice("Pilih kendaraan untuk melihat analisis konsumsi BBM.");
    return;
  }

  if (subtitle) {
    subtitle.textContent = `${vehicle.name} • ${fuelLogs.length} catatan BBM • metode full-to-full`;
  }

  const cacheKey = buildCacheKey(vehicle.id, fuelLogs);
  const cached = force ? null : readCache(cacheKey);

  if (cached) {
    setStatus("tersimpan", "idle");
    body.innerHTML = renderFuelConsumptionBody(cached);
    return;
  }

  setStatus("menghitung", "idle");
  body.innerHTML = renderNotice("Menghitung konsumsi BBM dengan mesin Python…");

  try {
    const report = await requestFuelConsumption({ vehicle, fuelLogs });
    writeCache(cacheKey, report);
    setStatus("python", "ok");
    body.innerHTML = renderFuelConsumptionBody(report);
  } catch (err) {
    const stale = readCache(cacheKey);
    if (stale) {
      setStatus("cache lama", "warn");
      body.innerHTML = renderFuelConsumptionBody(stale);
      return;
    }

    setStatus("tidak tersedia", "error");
    body.innerHTML = renderNotice(
      `Analisis Python belum bisa dihubungi (${err instanceof Error ? err.message : "galat jaringan"}). ` +
        "Endpoint /api/fuel-consumption hanya aktif saat aplikasi berjalan di Vercel.",
      true
    );
  }
}
