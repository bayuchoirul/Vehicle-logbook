import { findNearbyStations } from "../../services/nearby-station-service.js";
import { escapeHtml, qs, showToast } from "../../utils/dom.js";
import { summarizeFallbackStations } from "../../utils/station-finder.js";
import { statusTone } from "../../utils/ui-tokens.js";

const DEFAULT_GMAPS_URL = "https://www.google.com/maps/search/?api=1&query=SPBU%20terdekat";

const STATION_BRAND_BADGE = {
  Pertamina: "bg-rose-100 text-rose-800",
  Shell: "bg-amber-100 text-amber-800",
  BP: "bg-emerald-100 text-emerald-800",
  Vivo: "bg-sky-100 text-sky-800",
  Lainnya: statusTone("neutral").badge
};

/**
 * Creates the Nearby SPBU card controller (GPS lookup, fallback history list, quick fill).
 *
 * @param {{
 *   getFuelLogs: () => import("../../types.js").FuelLog[],
 *   isAdmin: () => boolean,
 *   onQuickFill: (prefill: { stationName: string, fuelHint: string }) => void
 * }} ctx
 * @returns {{
 *   bind: () => void,
 *   render: () => void,
 *   reset: () => void,
 *   lookup: () => Promise<void>
 * }}
 */
export function createNearbyStationsController({ getFuelLogs, isAdmin, onQuickFill }) {
  /** @type {import("../../types.js").NearbyStationsState} */
  let nearbyState = { loading: false, mode: "idle", warningMessage: "", items: [], canRetry: false };

  const render = () => {
    const bodyEl = qs("#nearby-stations-body");
    if (!bodyEl) return;

    const subtitleEl = qs("#nearby-stations-subtitle");
    const { loading, mode, warningMessage } = nearbyState;

    const stations =
      mode === "idle" ? summarizeFallbackStations(getFuelLogs(), 5) : nearbyState.items;

    if (subtitleEl) {
      if (loading) {
        subtitleEl.textContent = "Mengambil koordinat GPS & mencari SPBU radius 3 km...";
      } else if (mode === "live") {
        subtitleEl.textContent = `Menampilkan ${stations.length} SPBU terdekat dalam radius 3 km dari posisi GPS Anda`;
      } else if (mode === "cached") {
        subtitleEl.textContent = `Menampilkan ${stations.length} SPBU dari cache sesi ini (radius 3 km)`;
      } else if (mode === "fallback") {
        subtitleEl.textContent = "Menampilkan riwayat SPBU lokal dari catatan pengisian Anda";
      } else {
        subtitleEl.textContent = "Klik 'Cari SPBU Terdekat' untuk deteksi GPS radius 3 km";
      }
    }

    const radiusEl = qs("#nearby-stations-radius");
    if (radiusEl) {
      radiusEl.textContent =
        mode === "fallback" ? "Riwayat lokal" : mode === "live" ? "Radius 3 km" : "Radius 3 km";
    }

    const gmapsLink = /** @type {HTMLAnchorElement | null} */ (qs("#link-nearby-gmaps"));
    if (gmapsLink) {
      gmapsLink.href = stations[0]?.mapsUrl || DEFAULT_GMAPS_URL;
    }

    if (loading) {
      bodyEl.innerHTML = `
      <div class="rounded-xl border border-sky-100 bg-sky-50/70 px-4 py-3 text-xs font-medium text-sky-800">
        Sedang mendeteksi lokasi GPS dan mencari SPBU di sekitar Anda...
      </div>
    `;
      return;
    }

    const warningHtml = warningMessage
      ? `<div class="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-800">${escapeHtml(
          warningMessage
        )}</div>`
      : "";

    const retryHtml = nearbyState.canRetry
      ? `<button
          type="button"
          data-retry-nearby
          class="mt-2 inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Coba lagi
        </button>`
      : "";

    if (!stations.length) {
      bodyEl.innerHTML = `${warningHtml}<p class="text-sm text-slate-500">Belum ada daftar SPBU. Klik <strong>Cari SPBU Terdekat</strong> untuk mencari menggunakan GPS perangkat Anda.</p>${retryHtml}`;
      return;
    }

    const admin = isAdmin();
    const listHtml = stations
      .map((station) => {
        const badgeCls = STATION_BRAND_BADGE[station.brand] || STATION_BRAND_BADGE.Lainnya;
        const distBadgeCls =
          station.source === "live"
            ? "bg-emerald-100 text-emerald-800"
            : statusTone("neutral").badge;

        const metaSub =
          station.source === "live"
            ? "OpenStreetMap • Klik Rute untuk navigasi"
            : station.lastFuelProduct
              ? `Produk terakhir: ${station.lastFuelProduct}`
              : "Riwayat pengisian kendaraan ini";

        const quickFillBtn = admin
          ? `<button
            type="button"
            data-quick-fill-station="${escapeHtml(station.name)}"
            data-quick-fill-brand="${escapeHtml(
              station.lastFuelProduct || (station.brand !== "Lainnya" ? station.brand : "")
            )}"
            class="shrink-0 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 transition"
          >
            + Isi di Sini
          </button>`
          : "";

        return `
        <div class="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="rounded-md px-1.5 py-0.5 text-[10px] font-bold ${badgeCls}">${escapeHtml(
          station.brand
        )}</span>
              <p class="min-w-0 text-sm font-semibold text-slate-900 break-words">${escapeHtml(
                station.name
              )}</p>
              ${
                station.distanceLabel
                  ? `<span class="rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${distBadgeCls}">${escapeHtml(
                      station.distanceLabel
                    )}</span>`
                  : ""
              }
            </div>
            <p class="mt-0.5 text-[11px] text-slate-500 break-words">${escapeHtml(metaSub)}</p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <a
              href="${escapeHtml(station.mapsUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Rute
            </a>
            ${quickFillBtn}
          </div>
        </div>
      `;
      })
      .join("");

    bodyEl.innerHTML = warningHtml + listHtml + retryHtml;
  };

  const reset = () => {
    nearbyState = { loading: false, mode: "idle", warningMessage: "", items: [], canRetry: false };
    render();
  };

  const lookup = async ({ forceRefresh = false } = {}) => {
    if (nearbyState.loading) return;

    const btn = /** @type {HTMLButtonElement | null} */ (qs("#btn-find-nearby-stations"));
    nearbyState.loading = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Mencari GPS...";
    }
    render();

    try {
      const result = await findNearbyStations({
        fuelLogs: getFuelLogs(),
        radiusMeters: 3000,
        limit: 5,
        forceRefresh
      });

      nearbyState.mode = result.source;
      nearbyState.items = result.stations;
      nearbyState.warningMessage = result.warningMessage;
      nearbyState.canRetry = Boolean(result.canRetry);

      if (result.source === "live") {
        showToast(`Ditemukan ${result.stations.length} SPBU terdekat.`, "success");
      } else if (result.source === "cached") {
        showToast("Menampilkan SPBU dari cache sesi ini.", "info");
      } else if (result.warningMessage) {
        showToast(result.warningMessage, "info");
      }
    } finally {
      nearbyState.loading = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Perbarui Lokasi";
      }
      render();
    }
  };

  const bind = () => {
    qs("#btn-find-nearby-stations")?.addEventListener("click", async () => {
      await lookup();
    });

    qs("#nearby-stations-body")?.addEventListener("click", async (event) => {
      const target = /** @type {HTMLElement} */ (event.target);

      if (target.closest("[data-retry-nearby]")) {
        await lookup({ forceRefresh: true });
        return;
      }

      const btn = target.closest("[data-quick-fill-station]");
      if (!btn) return;
      const stationName = btn.getAttribute("data-quick-fill-station") || "";
      const fuelHint = btn.getAttribute("data-quick-fill-brand") || "";
      onQuickFill({ stationName, fuelHint });
    });
  };

  return { bind, render, reset, lookup };
}
