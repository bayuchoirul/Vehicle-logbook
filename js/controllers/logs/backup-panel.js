import { exportAllData, listVehicles, restoreBackup } from "../../services/vehicle-service.js";
import { buildBackupFilename, parseBackupPayload, summarizeBackup } from "../../utils/backup.js";
import { populateVehicleSelect, qs, triggerTextFileDownload } from "../../utils/dom.js";
import { ensureAdminOrToast, state } from "./state.js";

/**
 * JSON backup export & restore handlers for the logs page.
 *
 * @module controllers/logs/backup-panel
 */

/**
 * @param {string} message
 * @param {"info" | "success" | "error"} [tone="info"]
 */
export function setBackupStatus(message, tone = "info") {
  const el = qs("#backup-status");
  if (!el) return;

  el.textContent = message;
  el.classList.remove(
    "hidden",
    "text-slate-500",
    "text-emerald-700",
    "text-rose-700",
    "dark:text-slate-400",
    "dark:text-emerald-300",
    "dark:text-rose-300"
  );
  el.classList.add(
    tone === "success"
      ? "text-emerald-700"
      : tone === "error"
        ? "text-rose-700"
        : "text-slate-500"
  );
  el.classList.add(
    tone === "success"
      ? "dark:text-emerald-300"
      : tone === "error"
        ? "dark:text-rose-300"
        : "dark:text-slate-400"
  );
}

export async function handleBackupExport() {
  const button = /** @type {HTMLButtonElement | null} */ (qs("#btn-backup-export"));
  if (button) button.disabled = true;
  setBackupStatus("Menyiapkan backup...");

  try {
    const payload = await exportAllData();
    const summary = summarizeBackup(payload);

    triggerTextFileDownload(
      buildBackupFilename(payload.exported_at),
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8;"
    );

    setBackupStatus(
      `Backup terunduh: ${summary.vehicles} kendaraan, ${summary.fuelLogs} log BBM, ${summary.maintenanceLogs} log servis.`,
      "success"
    );
  } catch (err) {
    setBackupStatus(err instanceof Error ? err.message : "Gagal membuat backup.", "error");
  } finally {
    if (button) button.disabled = false;
  }
}

/**
 * @param {File | null | undefined} file
 * @param {() => Promise<void>} reloadLogs
 */
export async function handleBackupRestore(file, reloadLogs) {
  if (!file) return;
  if (!ensureAdminOrToast("memulihkan backup")) return;

  let payload;
  try {
    payload = parseBackupPayload(await file.text());
  } catch (err) {
    setBackupStatus(err instanceof Error ? err.message : "File backup tidak valid.", "error");
    return;
  }

  const summary = summarizeBackup(payload);
  const confirmed = window.confirm(
    `Pulihkan ${summary.vehicles} kendaraan, ${summary.fuelLogs} log BBM, dan ${summary.maintenanceLogs} log servis?\n\nData akan DITAMBAHKAN ke akun ini, bukan menggantikan data yang sudah ada.`
  );
  if (!confirmed) return;

  const button = /** @type {HTMLButtonElement | null} */ (qs("#btn-backup-restore"));
  if (button) button.disabled = true;
  setBackupStatus("Memulihkan data...");

  try {
    const result = await restoreBackup(payload, {
      onProgress: ({ phase, done, total }) => {
        const label =
          phase === "vehicle" ? "kendaraan" : phase === "fuel" ? "log BBM" : "log servis";
        setBackupStatus(`Memulihkan ${label} ${done}/${total}...`);
      }
    });

    state.vehicles = await listVehicles();
    if (!state.activeVehicleId && state.vehicles.length) {
      state.activeVehicleId = state.vehicles[0].id;
    }
    populateVehicleSelect(
      /** @type {HTMLSelectElement | null} */ (qs("#logs-vehicle-selector")),
      state.vehicles,
      state.activeVehicleId
    );
    await reloadLogs();

    setBackupStatus(
      `Pemulihan selesai: ${result.vehicles} kendaraan, ${result.fuelLogs} log BBM, ${result.maintenanceLogs} log servis.`,
      "success"
    );
  } catch (err) {
    setBackupStatus(err instanceof Error ? err.message : "Gagal memulihkan backup.", "error");
  } finally {
    if (button) button.disabled = false;
  }
}
