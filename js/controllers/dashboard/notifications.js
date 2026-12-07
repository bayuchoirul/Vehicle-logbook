import {
  getNotificationPermission,
  requestNotificationPermission
} from "../../services/notification-service.js";
import { qs, showToast } from "../../utils/dom.js";

/**
 * "Aktifkan Notifikasi" button wiring.
 *
 * @module controllers/dashboard/notifications
 */

/**
 * @param {{ onEnabled: () => void }} deps
 */
export function bindNotificationButton({ onEnabled }) {
  const button = qs("#btn-enable-notifications");
  if (!button) return;

  const syncLabel = () => {
    const permission = getNotificationPermission();
    button.textContent =
      permission === "granted"
        ? "Notifikasi Aktif"
        : permission === "denied"
          ? "Notifikasi Diblokir"
          : "Aktifkan Notifikasi";
  };

  syncLabel();

  button.addEventListener("click", async () => {
    const permission = await requestNotificationPermission();
    syncLabel();

    if (permission === "granted") {
      showToast("Notifikasi pengingat diaktifkan.", "success");
      onEnabled();
    } else if (permission === "denied") {
      showToast("Notifikasi diblokir browser. Ubah izin situs untuk mengaktifkan.", "error");
    } else if (permission === "unsupported") {
      showToast("Browser ini tidak mendukung notifikasi.", "info");
    }
  });
}
