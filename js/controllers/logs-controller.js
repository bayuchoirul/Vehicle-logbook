import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import {
  deleteFuelLog,
  deleteMaintenanceLog,
  listFuelLogs,
  listMaintenanceLogs,
  listVehicles,
  updateFuelLog,
  updateMaintenanceLog
} from "../services/vehicle-service.js";
import {
  MAINTENANCE_CATEGORIES,
  formatDateID,
  formatIDR,
  formatLiters,
  formatNumber
} from "../utils/metrics.js";
import {
  bindModalDismissHandlers,
  closeModal,
  escapeHtml,
  openModal,
  qs,
  setButtonLoading,
  setModalError,
  showToast
} from "../utils/dom.js";

const STORAGE_VEHICLE_KEY = "vehicle_logbook_active_vehicle_id";

const state = {
  isAdmin: false,
  /** @type {import("../types.js").Vehicle[]} */
  vehicles: [],
  activeVehicleId: "",
  activeTab: /** @type {"fuel" | "maintenance"} */ ("fuel"),
  searchQuery: "",
  /** @type {import("../types.js").FuelLog[]} */
  fuelLogs: [],
  /** @type {import("../types.js").MaintenanceLog[]} */
  maintenanceLogs: []
};

function renderRoleBadge() {
  const emailEl = qs("#user-email");
  if (!emailEl) return;
  const currentEmail = emailEl.textContent || "";
  const badge = state.isAdmin
    ? `<span class="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Admin</span>`
    : `<span class="ml-1.5 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">Read-Only</span>`;
  emailEl.innerHTML = `${escapeHtml(currentEmail)}${badge}`;
}

function renderVehicleOptions() {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#logs-vehicle-selector"));
  if (!select) return;

  if (!state.vehicles.length) {
    select.innerHTML = `<option value="">Belum ada kendaraan</option>`;
    return;
  }

  select.innerHTML = state.vehicles
    .map((v) => {
      const label = v.plate_number ? `${v.name} (${v.plate_number})` : v.name;
      const selected = v.id === state.activeVehicleId ? "selected" : "";
      return `<option value="${escapeHtml(v.id)}" ${selected}>${escapeHtml(label)}</option>`;
    })
    .join("");
}

function renderTabCounters() {
  const fuelTab = qs("#tab-fuel");
  const maintTab = qs("#tab-maint");
  if (fuelTab) fuelTab.textContent = `Log BBM (${state.fuelLogs.length})`;
  if (maintTab) maintTab.textContent = `Log Servis (${state.maintenanceLogs.length})`;

  const activeClasses = ["bg-white", "text-slate-900", "shadow-xs"];
  const inactiveClasses = ["text-slate-600", "hover:text-slate-900"];

  if (state.activeTab === "fuel") {
    fuelTab?.classList.add(...activeClasses);
    fuelTab?.classList.remove(...inactiveClasses);
    maintTab?.classList.remove(...activeClasses);
    maintTab?.classList.add(...inactiveClasses);
  } else {
    maintTab?.classList.add(...activeClasses);
    maintTab?.classList.remove(...inactiveClasses);
    fuelTab?.classList.remove(...activeClasses);
    fuelTab?.classList.add(...inactiveClasses);
  }
}

function renderLogsList() {
  const container = qs("#logs-list-container");
  if (!container) return;

  renderTabCounters();
  const q = state.searchQuery.trim().toLowerCase();

  if (state.activeTab === "fuel") {
    const filtered = state.fuelLogs.filter((f) => {
      if (!q) return true;
      return (
        String(f.fuel_brand || "").toLowerCase().includes(q) ||
        String(f.station_name || "").toLowerCase().includes(q) ||
        String(f.logged_at || "").includes(q) ||
        String(f.odometer_km || "").includes(q)
      );
    });

    if (!filtered.length) {
      container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500">Tidak ada catatan BBM yang cocok.</p>`;
      return;
    }

    container.innerHTML = filtered
      .map((f) => {
        const adminActions = state.isAdmin
          ? `
            <button
              type="button"
              data-edit-fuel="${escapeHtml(f.id)}"
              class="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
            >
              Edit
            </button>
            <button
              type="button"
              data-delete-fuel="${escapeHtml(f.id)}"
              class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Hapus
            </button>
          `
          : "";

        return `
          <div class="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <p class="text-sm font-bold text-slate-900">${escapeHtml(f.fuel_brand || "BBM")}</p>
                <span class="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
                  ${formatLiters(f.liters)}
                </span>
                ${
                  f.is_full_tank
                    ? `<span class="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Full Tank</span>`
                    : ""
                }
              </div>
              <p class="mt-1 text-xs text-slate-500">
                ${escapeHtml(formatDateID(f.logged_at))} • ${formatNumber(f.odometer_km, 0)} km${
                  f.station_name ? ` • ${escapeHtml(f.station_name)}` : ""
                }
              </p>
            </div>
            <div class="flex items-center gap-2">
              <p class="text-sm font-bold text-slate-900">${escapeHtml(formatIDR(f.total_cost))}</p>
              ${adminActions}
            </div>
          </div>
        `;
      })
      .join("");
    return;
  }

  const filteredMaint = state.maintenanceLogs.filter((m) => {
    if (!q) return true;
    return (
      String(m.title || "").toLowerCase().includes(q) ||
      String(m.workshop_name || "").toLowerCase().includes(q) ||
      String(MAINTENANCE_CATEGORIES[m.category] || m.category).toLowerCase().includes(q) ||
      String(m.logged_at || "").includes(q)
    );
  });

  if (!filteredMaint.length) {
    container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500">Tidak ada catatan servis yang cocok.</p>`;
    return;
  }

  container.innerHTML = filteredMaint
    .map((m) => {
      const adminActions = state.isAdmin
        ? `
          <button
            type="button"
            data-edit-maint="${escapeHtml(m.id)}"
            class="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
          >
            Edit
          </button>
          <button
            type="button"
            data-delete-maint="${escapeHtml(m.id)}"
            class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Hapus
          </button>
        `
        : "";

      return `
        <div class="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <p class="text-sm font-bold text-slate-900">${escapeHtml(m.title)}</p>
              <span class="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                ${escapeHtml(MAINTENANCE_CATEGORIES[m.category] || m.category)}
              </span>
            </div>
            <p class="mt-1 text-xs text-slate-500">
              ${escapeHtml(formatDateID(m.logged_at))} • ${formatNumber(m.odometer_km, 0)} km${
                m.workshop_name ? ` • ${escapeHtml(m.workshop_name)}` : ""
              }${m.next_due_km ? ` • Next: ${formatNumber(m.next_due_km, 0)} km` : ""}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <p class="text-sm font-bold text-slate-900">${escapeHtml(formatIDR(m.total_cost))}</p>
            ${adminActions}
          </div>
        </div>
      `;
    })
    .join("");
}

async function loadLogsForActiveVehicle() {
  if (!state.activeVehicleId) {
    state.fuelLogs = [];
    state.maintenanceLogs = [];
    renderLogsList();
    return;
  }

  localStorage.setItem(STORAGE_VEHICLE_KEY, state.activeVehicleId);
  const [fuelLogs, maintenanceLogs] = await Promise.all([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId)
  ]);
  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;
  renderLogsList();
}

function bindLogsEvents() {
  bindModalDismissHandlers();

  qs("#btn-signout")?.addEventListener("click", async () => {
    await signOut("./login.html");
  });

  qs("#logs-vehicle-selector")?.addEventListener("change", async (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.activeVehicleId = select.value;
    await loadLogsForActiveVehicle();
  });

  qs("#tab-fuel")?.addEventListener("click", () => {
    state.activeTab = "fuel";
    renderLogsList();
  });

  qs("#tab-maint")?.addEventListener("click", () => {
    state.activeTab = "maintenance";
    renderLogsList();
  });

  qs("#logs-search")?.addEventListener("input", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.searchQuery = input.value;
    renderLogsList();
  });

  qs("#logs-list-container")?.addEventListener("click", async (event) => {
    const target = /** @type {HTMLElement} */ (event.target);

    const editFuelBtn = target.closest("[data-edit-fuel]");
    if (editFuelBtn) {
      if (!state.isAdmin) {
        showToast("Hanya user Admin yang dapat mengedit log.", "error");
        return;
      }
      const id = editFuelBtn.getAttribute("data-edit-fuel") || "";
      const log = state.fuelLogs.find((item) => item.id === id);
      if (!log) return;

      setModalError("modal-edit-fuel", "");
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-id")).value = log.id;
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-date")).value = String(log.logged_at).slice(0, 10);
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-odometer")).value = String(log.odometer_km);
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-brand")).value = log.fuel_brand || "Pertamax";
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-price")).value = String(log.price_per_liter);
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-total")).value = String(log.total_cost);
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-station")).value = log.station_name || "";
      /** @type {HTMLInputElement} */ (qs("#edit-fuel-full")).checked = Boolean(log.is_full_tank);
      openModal("modal-edit-fuel");
      return;
    }

    const editMaintBtn = target.closest("[data-edit-maint]");
    if (editMaintBtn) {
      if (!state.isAdmin) {
        showToast("Hanya user Admin yang dapat mengedit log.", "error");
        return;
      }
      const id = editMaintBtn.getAttribute("data-edit-maint") || "";
      const log = state.maintenanceLogs.find((item) => item.id === id);
      if (!log) return;

      setModalError("modal-edit-maint", "");
      /** @type {HTMLInputElement} */ (qs("#edit-maint-id")).value = log.id;
      /** @type {HTMLInputElement} */ (qs("#edit-maint-date")).value = String(log.logged_at).slice(0, 10);
      /** @type {HTMLInputElement} */ (qs("#edit-maint-odometer")).value = String(log.odometer_km);
      /** @type {HTMLSelectElement} */ (qs("#edit-maint-category")).value = log.category || "other";
      /** @type {HTMLInputElement} */ (qs("#edit-maint-cost")).value = String(log.total_cost);
      /** @type {HTMLInputElement} */ (qs("#edit-maint-title")).value = log.title || "";
      /** @type {HTMLInputElement} */ (qs("#edit-maint-workshop")).value = log.workshop_name || "";
      /** @type {HTMLInputElement} */ (qs("#edit-maint-next-due")).value = log.next_due_km
        ? String(log.next_due_km)
        : "";
      openModal("modal-edit-maint");
      return;
    }

    const delFuelBtn = target.closest("[data-delete-fuel]");
    if (delFuelBtn) {
      if (!state.isAdmin) {
        showToast("Hanya user Admin yang dapat menghapus log.", "error");
        return;
      }
      const id = delFuelBtn.getAttribute("data-delete-fuel") || "";
      if (!id || !window.confirm("Hapus catatan BBM ini?")) return;
      try {
        await deleteFuelLog(id);
        await loadLogsForActiveVehicle();
        showToast("Catatan BBM dihapus.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Gagal menghapus log BBM.", "error");
      }
      return;
    }

    const delMaintBtn = target.closest("[data-delete-maint]");
    if (delMaintBtn) {
      if (!state.isAdmin) {
        showToast("Hanya user Admin yang dapat menghapus log.", "error");
        return;
      }
      const id = delMaintBtn.getAttribute("data-delete-maint") || "";
      if (!id || !window.confirm("Hapus catatan servis ini?")) return;
      try {
        await deleteMaintenanceLog(id);
        await loadLogsForActiveVehicle();
        showToast("Catatan servis dihapus.", "success");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Gagal menghapus log servis.", "error");
      }
    }
  });

  qs("#form-edit-fuel")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.isAdmin) {
      showToast("Akses ditolak: hanya Admin yang dapat mengedit.", "error");
      return;
    }

    setModalError("modal-edit-fuel", "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-edit-fuel"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const id = String(formData.get("id") || "");
      await updateFuelLog(id, {
        logged_at: String(formData.get("logged_at") || ""),
        odometer_km: Number(String(formData.get("odometer_km") || "").replace(",", ".")),
        fuel_brand: String(formData.get("fuel_brand") || "Pertamax"),
        price_per_liter: Number(String(formData.get("price_per_liter") || "").replace(",", ".")),
        total_cost: Number(String(formData.get("total_cost") || "").replace(",", ".")),
        station_name: String(formData.get("station_name") || ""),
        is_full_tank: formData.get("is_full_tank") === "on"
      });

      closeModal("modal-edit-fuel");
      await loadLogsForActiveVehicle();
      showToast("Catatan BBM berhasil diperbarui.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memperbarui catatan BBM.";
      setModalError("modal-edit-fuel", msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  qs("#form-edit-maint")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.isAdmin) {
      showToast("Akses ditolak: hanya Admin yang dapat mengedit.", "error");
      return;
    }

    setModalError("modal-edit-maint", "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-edit-maint"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const id = String(formData.get("id") || "");
      const nextDueRaw = String(formData.get("next_due_km") || "").trim();

      await updateMaintenanceLog(id, {
        logged_at: String(formData.get("logged_at") || ""),
        odometer_km: Number(String(formData.get("odometer_km") || "").replace(",", ".")),
        category: /** @type {import("../types.js").MaintenanceLog["category"]} */ (
          String(formData.get("category") || "other")
        ),
        title: String(formData.get("title") || ""),
        workshop_name: String(formData.get("workshop_name") || ""),
        total_cost: Number(String(formData.get("total_cost") || "0").replace(",", ".")),
        next_due_km: nextDueRaw ? Number(nextDueRaw.replace(",", ".")) : null
      });

      closeModal("modal-edit-maint");
      await loadLogsForActiveVehicle();
      showToast("Catatan servis berhasil diperbarui.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memperbarui catatan servis.";
      setModalError("modal-edit-maint", msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });
}

async function initLogsPage() {
  try {
    const user = await requireAuth("./login.html");
    state.isAdmin = isAdminUser(user);

    const userEmailEl = qs("#user-email");
    if (userEmailEl) userEmailEl.textContent = user.email || "";
    renderRoleBadge();

    bindLogsEvents();

    state.vehicles = await listVehicles();
    const savedId = localStorage.getItem(STORAGE_VEHICLE_KEY) || "";
    if (savedId && state.vehicles.some((v) => v.id === savedId)) {
      state.activeVehicleId = savedId;
    } else if (state.vehicles.length > 0) {
      state.activeVehicleId = state.vehicles[0].id;
    }

    renderVehicleOptions();
    await loadLogsForActiveVehicle();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat riwayat log.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initLogsPage);