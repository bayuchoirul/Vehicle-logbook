import {
  createFuelLog,
  createMaintenanceLog
} from "../../services/vehicle-service.js";
import {
  flushQueue,
  isOffline,
  queueSize,
  subscribeQueue
} from "../../services/offline-queue.js";
import { qs, showToast } from "../../utils/dom.js";

/**
 * Offline banner + queue synchronisation for the dashboard.
 *
 * @module controllers/dashboard/offline-sync
 */

/**
 * @param {{ onSynced: () => Promise<void> }} deps
 */
export function createOfflineSyncController({ onSynced }) {
  function renderBanner() {
    const banner = qs("#offline-banner");
    const text = qs("#offline-banner-text");
    if (!banner) return;

    const pending = queueSize();
    const offline = isOffline();

    if (!offline && pending === 0) {
      banner.classList.add("hidden");
      banner.classList.remove("flex");
      return;
    }

    banner.classList.remove("hidden");
    banner.classList.add("flex");

    if (text) {
      text.textContent = offline
        ? pending > 0
          ? `Mode offline: ${pending} catatan menunggu sinkronisasi.`
          : "Mode offline: catatan baru disimpan di perangkat."
        : `${pending} catatan offline menunggu sinkronisasi.`;
    }
  }

  /**
   * @param {{ silent?: boolean }} [options]
   */
  async function sync({ silent = false } = {}) {
    if (!queueSize()) {
      renderBanner();
      return;
    }

    if (isOffline()) {
      renderBanner();
      if (!silent) showToast("Masih offline. Catatan tetap tersimpan di perangkat.", "info");
      return;
    }

    const result = await flushQueue({ createFuelLog, createMaintenanceLog });
    renderBanner();

    if (result.synced > 0) {
      await onSynced();
      showToast(`${result.synced} catatan offline berhasil disinkronkan.`, "success");
    } else if (result.failed > 0 && !silent) {
      showToast(`Sinkronisasi gagal untuk ${result.failed} catatan. Coba lagi nanti.`, "error");
    }
  }

  function bind() {
    renderBanner();
    subscribeQueue(() => renderBanner());
    qs("#btn-sync-offline")?.addEventListener("click", () => {
      void sync();
    });
    window.addEventListener("online", () => {
      void sync({ silent: true });
    });
    window.addEventListener("offline", () => renderBanner());
  }

  return { renderBanner, sync, bind };
}
