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
import { formatDateID } from "../utils/date.js";
import {
  bindModalDismissHandlers,
  closeModal,
  escapeHtml,
  openModal,
  populateVehicleSelect,
  qs,
  renderUserRoleBadge,
  resolveInitialVehicleId,
  saveActiveVehicleId,
  setButtonLoading,
  setInputValue,
  setModalError,
  showToast
} from "../utils/dom.js";
import {
  MAINTENANCE_CATEGORIES,
  formatIDR,
  formatLiters,
  formatNumber,
  parseNumericInput
} from "../utils/metrics.js";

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

function ensureAdminOrToast(actionLabel) {
  if (state.isAdmin) return true;
  showToast(`Hanya user Admin yang dapat ${actionLabel}.`, "error");
  return false;
}

/**
 * @param {"fuel" | "maint"} kind
 * @param {string} id
 * @returns {string}
 */
function renderAdminActions(kind, id) {
  if (!state.isAdmin) return "";
  const safeId = escapeHtml(id);
  return `
    <button
      type="button"
      data-edit-${kind}="${safeId}"
      class="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
    >
      Edit
    </button>
    <button
      type="button"
      data-delete-${kind}="${safeId}"
      class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
    >
      Hapus
    </button>
  `;
}

/**
 * @param {{
 *   title: string,
 *   badgesHtml: string,
 *   metaLine: string,
 *   cost: number,
 *   adminActionsHtml: string
 * }} params
 * @returns {string}
 */
function renderLogRow({ title, badgesHtml, metaLine, cost, adminActionsHtml }) {
  return `
    <div class="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-sm font-bold text-slate-900">${escapeHtml(title)}</p>
          ${badgesHtml}
        </div>
        <p class="mt-1 text-xs text-slate-500">${metaLine}</p>
      </div>
      <div class="flex items-center gap-2">
        <p class="text-sm font-bold text-slate-900">${escapeHtml(formatIDR(cost))}</p>
        ${adminActionsHtml}
      </div>
    </div>
  `;
}

function renderTabCounters() {
  const fuelTab = qs("#tab-fuel");
  const maintTab = qs("#tab-maint");
  if (fuelTab) fuelTab.textContent = `Log BBM (${state.fuelLogs.length})`;
  if (maintTab) maintTab.textContent = `Log Servis (${state.maintenanceLogs.length})`;

  const activeClasses = ["bg-white", "text-slate-900", "shadow-xs"];
  const inactiveClasses = ["text-slate-600", "hover:text-slate-900"];

  const isFuel = state.activeTab === "fuel";
  const activeEl = isFuel ? fuelTab : maintTab;
  const inactiveEl = isFuel ? maintTab : fuelTab;

  activeEl?.classList.add(...activeClasses);
  activeEl?.classList.remove(...inactiveClasses);
  inactiveEl?.classList.remove(...activeClasses);
  inactiveEl?.classList.add(...inactiveClasses);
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
        const badgesHtml = `
          <span class="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
            ${formatLiters(f.liters)}
          </span>
          ${
            f.is_full_tank
              ? `<span class="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Full Tank</span>`
              : ""
          }
        `;
        const metaLine = `${escapeHtml(formatDateID(f.logged_at))} • ${formatNumber(
          f.odometer_km,
          0
        )} km${f.station_name ? ` • ${escapeHtml(f.station_name)}` : ""}`;

        return renderLogRow({
          title: f.fuel_brand || "BBM",
          badgesHtml,
          metaLine,
          cost: f.total_cost,
          adminActionsHtml: renderAdminActions("fuel", f.id)
        });
      })
      .join("");
    return;
  }

  const filteredMaint = state.maintenanceLogs.filter((m) => {
    if (!q) return true;
    const catLabel = MAINTENANCE_CATEGORIES[m.category] || m.category;
    return (
      String(m.title || "").toLowerCase().includes(q) ||
      String(m.workshop_name || "").toLowerCase().includes(q) ||
      String(catLabel).toLowerCase().includes(q) ||
      String(m.logged_at || "").includes(q)
    );
  });

  if (!filteredMaint.length) {
    container.innerHTML = `<p class="py-8 text-center text-sm text-slate-500">Tidak ada catatan servis yang cocok.</p>`;
    return;
  }

  container.innerHTML = filteredMaint
    .map((m) => {
      const catLabel = MAINTENANCE_CATEGORIES[m.category] || m.category;
      const badgesHtml = `
        <span class="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
          ${escapeHtml(catLabel)}
        </span>
      `;
      const metaLine = `${escapeHtml(formatDateID(m.logged_at))} • ${formatNumber(
        m.odometer_km,
        0
      )} km${m.workshop_name ? ` • ${escapeHtml(m.workshop_name)}` : ""}${
        m.next_due_km ? ` • Next: ${formatNumber(m.next_due_km, 0)} km` : ""
      }`;

      return renderLogRow({
        title: m.title,
        badgesHtml,
        metaLine,
        cost: m.total_cost,
        adminActionsHtml: renderAdminActions("maint", m.id)
      });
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

  saveActiveVehicleId(state.activeVehicleId);
  const [fuelLogs, maintenanceLogs] = await Promise.all([
    listFuelLogs(state.activeVehicleId),
    listMaintenanceLogs(state.activeVehicleId)
  ]);
  state.fuelLogs = fuelLogs;
  state.maintenanceLogs = maintenanceLogs;
  renderLogsList();
}

/**
 * @param {import("../types.js").FuelLog} log
 */
function openEditFuelModal(log) {
  setModalError("modal-edit-fuel", "");
  setInputValue("#edit-fuel-id", log.id);
  setInputValue("#edit-fuel-date", String(log.logged_at).slice(0, 10));
  setInputValue("#edit-fuel-odometer", String(log.odometer_km));
  setInputValue("#edit-fuel-brand", log.fuel_brand || "Pertamax");
  setInputValue("#edit-fuel-price", String(log.price_per_liter ?? ""));
  setInputValue("#edit-fuel-total", String(log.total_cost));
  setInputValue("#edit-fuel-station", log.station_name || "");
  const fullCheck = /** @type {HTMLInputElement | null} */ (qs("#edit-fuel-full"));
  if (fullCheck) fullCheck.checked = Boolean(log.is_full_tank);
  openModal("modal-edit-fuel");
}

/**
 * @param {import("../types.js").MaintenanceLog} log
 */
function openEditMaintModal(log) {
  setModalError("modal-edit-maint", "");
  setInputValue("#edit-maint-id", log.id);
  setInputValue("#edit-maint-date", String(log.logged_at).slice(0, 10));
  setInputValue("#edit-maint-odometer", String(log.odometer_km));
  setInputValue("#edit-maint-category", log.category || "other");
  setInputValue("#edit-maint-cost", String(log.total_cost));
  setInputValue("#edit-maint-title", log.title || "");
  setInputValue("#edit-maint-workshop", log.workshop_name || "");
  setInputValue("#edit-maint-next-due", log.next_due_km ? String(log.next_due_km) : "");
  openModal("modal-edit-maint");
}

/**
 * @param {{
 *   confirmText: string,
 *   successText: string,
 *   errorText: string,
 *   removeFn: () => Promise<void>
 * }} params
 */
async function confirmAndDeleteLog({ confirmText, successText, errorText, removeFn }) {
  if (!ensureAdminOrToast("menghapus log")) return;
  if (!window.confirm(confirmText)) return;
  try {
    await removeFn();
    await loadLogsForActiveVehicle();
    showToast(successText, "success");
  } catch (err) {
    showToast(err instanceof Error ? err.message : errorText, "error");
  }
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
      if (!ensureAdminOrToast("mengedit log")) return;
      const id = editFuelBtn.getAttribute("data-edit-fuel") || "";
      const log = state.fuelLogs.find((item) => item.id === id);
      if (log) openEditFuelModal(log);
      return;
    }

    const editMaintBtn = target.closest("[data-edit-maint]");
    if (editMaintBtn) {
      if (!ensureAdminOrToast("mengedit log")) return;
      const id = editMaintBtn.getAttribute("data-edit-maint") || "";
      const log = state.maintenanceLogs.find((item) => item.id === id);
      if (log) openEditMaintModal(log);
      return;
    }

    const delFuelBtn = target.closest("[data-delete-fuel]");
    if (delFuelBtn) {
      const id = delFuelBtn.getAttribute("data-delete-fuel") || "";
      if (!id) return;
      await confirmAndDeleteLog({
        confirmText: "Hapus catatan BBM ini?",
        successText: "Catatan BBM dihapus.",
        errorText: "Gagal menghapus log BBM.",
        removeFn: () => deleteFuelLog(id)
      });
      return;
    }

    const delMaintBtn = target.closest("[data-delete-maint]");
    if (delMaintBtn) {
      const id = delMaintBtn.getAttribute("data-delete-maint") || "";
      if (!id) return;
      await confirmAndDeleteLog({
        confirmText: "Hapus catatan servis ini?",
        successText: "Catatan servis dihapus.",
        errorText: "Gagal menghapus log servis.",
        removeFn: () => deleteMaintenanceLog(id)
      });
    }
  });

  qs("#form-edit-fuel")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ensureAdminOrToast("mengedit")) return;

    setModalError("modal-edit-fuel", "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-edit-fuel"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const id = String(formData.get("id") || "");
      await updateFuelLog(id, {
        logged_at: String(formData.get("logged_at") || ""),
        odometer_km: parseNumericInput(formData.get("odometer_km"), 0),
        fuel_brand: String(formData.get("fuel_brand") || "Pertamax"),
        price_per_liter: parseNumericInput(formData.get("price_per_liter"), 0),
        total_cost: parseNumericInput(formData.get("total_cost"), 0),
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
    if (!ensureAdminOrToast("mengedit")) return;

    setModalError("modal-edit-maint", "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-submit-edit-maint"));
    setButtonLoading(submitBtn, true);

    try {
      const formData = new FormData(form);
      const id = String(formData.get("id") || "");
      const nextDueKm = parseNumericInput(formData.get("next_due_km"), 0);

      await updateMaintenanceLog(id, {
        logged_at: String(formData.get("logged_at") || ""),
        odometer_km: parseNumericInput(formData.get("odometer_km"), 0),
        category: String(formData.get("category") || "other"),
        title: String(formData.get("title") || ""),
        workshop_name: String(formData.get("workshop_name") || ""),
        total_cost: parseNumericInput(formData.get("total_cost"), 0),
        next_due_km: nextDueKm > 0 ? nextDueKm : null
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
    renderUserRoleBadge(user.email || "", state.isAdmin);
    bindLogsEvents();

    state.vehicles = await listVehicles();
    state.activeVehicleId = resolveInitialVehicleId(state.vehicles);

    populateVehicleSelect(
      /** @type {HTMLSelectElement | null} */ (qs("#logs-vehicle-selector")),
      state.vehicles,
      state.activeVehicleId
    );
    await loadLogsForActiveVehicle();
  } catch (err) {
    if (err instanceof Error && err.message === "AUTH_REDIRECT") return;
    showToast(err instanceof Error ? err.message : "Gagal memuat riwayat log.", "error");
  }
}

document.addEventListener("DOMContentLoaded", initLogsPage);
