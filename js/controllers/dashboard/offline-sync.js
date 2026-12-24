import {
  createFuelLog,
  createMaintenanceLog,
  createTrip
} from "../../services/vehicle-service.js";
import {
  flushQueue,
  isOffline,
  listQueue,
  queueSize,
  removeQueueItem,
  subscribeQueue
} from "../../services/offline-queue.js";
import { escapeHtml, qs, showToast } from "../../utils/dom.js";
import { formatDateID } from "../../utils/date.js";
import { formatIDR } from "../../utils/metrics.js";

/**
 * Offline banner, pending-queue panel and queue synchronisation.
 *
 * @module controllers/dashboard/offline-sync
 */

const KIND_LABEL = { fuel: "BBM", maintenance: "Servis", trip: "Perjalanan" };

/**
 * @param {import("../../services/offline-queue.js").QueuedLog} item
 * @returns {string}
 */
function describeItem(item) {
  const payload = item.payload || {};
  const title =
    item.kind === "fuel"
      ? String(payload.fuel_brand || "BBM")
      : item.kind === "trip"
        ? `${String(payload.origin || "—")} → ${String(payload.destination || "—")}`
        : String(payload.title || "Servis");
  const cost = Number(payload.total_cost) || 0;
  const date = item.loggedAt ? formatDateID(item.loggedAt) : "—";
  const attempts = Number(item.attempts) || 0;
  const blocked = item.blockedBy === "schema-cache";
  const meta =
    item.kind === "trip"
      ? `${Number(payload.distance_km) || 0} km`
      : formatIDR(cost);
  const statusLabel = blocked
    ? "Menunggu cache PostgREST"
    : attempts > 0
      ? `${attempts}x gagal`
      : "";

  return `
    <li class="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            ${escapeHtml(KIND_LABEL[item.kind] || item.kind)}
          </span>
          <p class="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(title)}</p>
        </div>
        <p class="mt-0.5 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
          ${escapeHtml(date)} • ${escapeHtml(meta)}${
            statusLabel ? ` • ${escapeHtml(statusLabel)}` : ""
          }
        </p>
        ${
          item.lastError
            ? `<p class="mt-0.5 truncate text-[10px] text-rose-600 dark:text-rose-400">${escapeHtml(
                item.lastError
              )}</p>`
            : ""
        }
      </div>
      <button
        type="button"
        data-queue-remove="${escapeHtml(item.id)}"
        aria-label="Hapus catatan tertunda"
        class="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
      >
        Hapus
      </button>
    </li>
  `;
}

/**
 * @param {{ onSynced: () => Promise<void> }} deps
 */
export function createOfflineSyncController({ onSynced }) {
  function renderBanner() {
    const banner = qs("#offline-banner");
    const text = qs("#offline-banner-text");
    const list = qs("#offline-queue-list");
    const panel = qs("#offline-queue-panel");
    if (!banner) return;

    const pending = queueSize();
    const offline = isOffline();

    if (!offline && pending === 0) {
      banner.classList.add("hidden");
      banner.classList.remove("flex");
      panel?.classList.add("hidden");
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

    if (list && panel) {
      const queue = listQueue();
      panel.classList.toggle("hidden", queue.length === 0);
      list.innerHTML = queue.map(describeItem).join("");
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

    const result = await flushQueue({ createFuelLog, createMaintenanceLog, createTrip });
    renderBanner();

    if (result.synced > 0) {
      await onSynced();
      showToast(`${result.synced} catatan offline berhasil disinkronkan.`, "success");
    } else if (result.blocked > 0) {
      // The table exists; PostgREST just has not reloaded its schema cache.
      showToast(
        `${result.blocked} catatan tertahan karena cache PostgREST belum memuat tabel. ` +
          "Jalankan NOTIFY pgrst, 'reload schema'; di Supabase SQL Editor, lalu tekan Sinkronkan lagi.",
        "error"
      );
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

    qs("#offline-queue-list")?.addEventListener("click", (event) => {
      const target = /** @type {HTMLElement | null} */ (event.target);
      const button = target?.closest?.("[data-queue-remove]");
      if (!button) return;

      const id = button.getAttribute("data-queue-remove");
      if (!id) return;
      if (!window.confirm("Hapus catatan tertunda ini? Catatan tidak akan disinkronkan.")) return;

      if (removeQueueItem(id)) {
        showToast("Catatan tertunda dihapus.", "info");
      }
    });

    window.addEventListener("online", () => {
      void sync({ silent: true });
    });
    window.addEventListener("offline", () => renderBanner());
  }

  return { renderBanner, sync, bind };
}
