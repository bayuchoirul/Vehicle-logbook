import { escapeHtml, qs } from "../../utils/dom.js";
import { requestFuelConsumption } from "./fuel-consumption/api.js";
import { buildCacheKey, readCache, writeCache } from "./fuel-consumption/cache.js";
import { renderFuelConsumptionBody } from "./fuel-consumption/body.js";

/**
 * Fuel consumption card. Implementation lives in `./fuel-consumption/`:
 * cache, endpoint client, sparkline and report markup.
 *
 * @module controllers/dashboard/fuel-consumption
 */

export { buildCacheKey } from "./fuel-consumption/cache.js";
export { buildSparklinePath } from "./fuel-consumption/sparkline.js";
export { buildChartGeometry, renderTrendChart } from "./fuel-consumption/chart.js";
export { renderFuelConsumptionBody } from "./fuel-consumption/body.js";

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
  body.innerHTML = renderNotice("Menghitung konsumsi BBM dengan mesin Python...");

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
