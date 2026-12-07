import {
  createFuelLog,
  createMaintenanceLog,
  createVehicle,
  listVehicles,
  updateVehicle
} from "../../services/vehicle-service.js";
import {
  filterRulesByVehicleType,
  getVehicleMotorType
} from "../../utils/component-rules.js";
import { enqueueLog, isNetworkError, isOffline } from "../../services/offline-queue.js";
import { formatDateID, getLocalTodayIso } from "../../utils/date.js";
import {
  closeModal,
  createModalSubmitHandler,
  openModal,
  qs,
  setButtonLoading,
  setInputValue,
  setModalError,
  showToast
} from "../../utils/dom.js";
import {
  calculateLitersFromCost,
  calculateNextTaxDueDate,
  formatLiters,
  parseNumericInput,
  summarizeVehicleTelemetry
} from "../../utils/metrics.js";
import {
  renderFuelSelectOptions,
  renderMaintCategoryOptions,
  updateMaintIntervalHint
} from "./renderers.js";

/**
 * @param {import("../../types.js").FuelPriceOption[]} fuelPrices
 * @param {string} [preferredName]
 * @returns {import("../../types.js").FuelPriceOption | null}
 */
function resolveDefaultFuelOption(fuelPrices, preferredName) {
  if (!fuelPrices.length) return null;
  const target = String(preferredName || "").trim().toLowerCase();
  if (target) {
    const exact = fuelPrices.find((p) => p.product_name.toLowerCase() === target);
    if (exact) return exact;
    const partial = fuelPrices.find((p) => p.product_name.toLowerCase().includes(target));
    if (partial) return partial;
  }
  return fuelPrices.find((p) => p.product_name.toLowerCase() === "pertamax") || fuelPrices[0];
}

/**
 * Saves a log to Supabase, or queues it locally when the device is offline.
 *
 * @param {{
 *   kind: "fuel" | "maintenance",
 *   payload: Record<string, any>,
 *   create: (payload: any) => Promise<any>,
 *   loggedAt: string
 * }} params
 * @returns {Promise<{ queued: boolean }>}
 */
async function saveOrQueue({ kind, payload, create, loggedAt }) {
  if (isOffline()) {
    enqueueLog({ kind, payload, loggedAt });
    return { queued: true };
  }

  try {
    await create(payload);
    return { queued: false };
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueLog({ kind, payload, loggedAt });
      return { queued: true };
    }
    throw err;
  }
}

export function updateFuelLitersPreview() {
  const totalInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-total"));
  const priceInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-price"));
  const previewEl = qs("#fuel-liters-preview");
  if (!previewEl) return;

  const totalCost = parseNumericInput(totalInput?.value, 0);
  const pricePerLiter = parseNumericInput(priceInput?.value, 0);
  const liters = calculateLitersFromCost(totalCost, pricePerLiter);

  if (liters > 0) {
    previewEl.textContent = formatLiters(liters);
    previewEl.classList.remove("text-slate-400");
    previewEl.classList.add("text-sky-700");
  } else {
    previewEl.textContent = "0,00 L";
    previewEl.classList.remove("text-sky-700");
    previewEl.classList.add("text-slate-400");
  }
}

/**
 * Registers modal openers and form submit handlers for dashboard CRUD actions.
 *
 * @param {{
 *   state: import("../../types.js").DashboardModalState,
 *   getActiveVehicle: () => import("../../types.js").Vehicle | null,
 *   ensureAdminOrToast: () => boolean,
 *   onVehicleCreated: (created: import("../../types.js").Vehicle) => Promise<void>,
 *   onVehicleUpdated: () => void,
 *   onDataChanged: (meta?: { loggedAt?: string }) => Promise<void>
 * }} ctx
 */

/**
 * Registers modal openers and form submit handlers for dashboard CRUD actions.
 *
 * @param {{
 *   state: import("../../types.js").DashboardModalState,
 *   getActiveVehicle: () => import("../../types.js").Vehicle | null,
 *   ensureAdminOrToast: () => boolean,
 *   onVehicleCreated: (created: import("../../types.js").Vehicle) => Promise<void>,
 *   onVehicleUpdated: () => void,
 *   onDataChanged: (meta?: { loggedAt?: string }) => Promise<void>
 * }} ctx
 */
export function registerDashboardModals({

  state,
  getActiveVehicle,
  ensureAdminOrToast,
  onVehicleCreated,
  onVehicleUpdated,
  onDataChanged
}) {
  const openAddVehicleModal = () => {
    if (!ensureAdminOrToast()) return;
    setModalError("modal-add-vehicle", "");
    setInputValue("#add-vehicle-type", "matic");
    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#vehicle-fuel-type")),
      state.fuelPrices,
      "Pertamax"
    );
    openModal("modal-add-vehicle");
  };

  const openEditVehicleModal = () => {
    if (!ensureAdminOrToast()) return;
    const vehicle = getActiveVehicle();
    if (!vehicle) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      openAddVehicleModal();
      return;
    }

    setModalError("modal-edit-vehicle", "");
    const telemetry = summarizeVehicleTelemetry(
      vehicle,
      state.fuelLogs,
      state.maintenanceLogs,
      getLocalTodayIso()
    );

    setInputValue("#edit-vehicle-name", vehicle.name || "");
    setInputValue("#edit-vehicle-type", getVehicleMotorType(vehicle));
    setInputValue("#edit-vehicle-plate", vehicle.plate_number || "");
    setInputValue("#edit-vehicle-whatsapp", vehicle.whatsapp_number || "");
    setInputValue("#edit-vehicle-tank", String(vehicle.tank_capacity_liters ?? 3.7));
    setInputValue("#edit-vehicle-brand-model", vehicle.brand_model || "");
    setInputValue("#edit-vehicle-initial-odo", String(vehicle.initial_odometer_km ?? 0));
    setInputValue(
      "#edit-vehicle-current-odo",
      String(telemetry.currentOdometer ?? vehicle.initial_odometer_km ?? 0)
    );
    setInputValue(
      "#edit-vehicle-tax-due",
      vehicle.tax_due_date ? String(vehicle.tax_due_date).slice(0, 10) : ""
    );
    setInputValue(
      "#edit-vehicle-plate-due",
      vehicle.plate_due_date ? String(vehicle.plate_due_date).slice(0, 10) : ""
    );

    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#edit-vehicle-fuel-type")),
      state.fuelPrices,
      vehicle.fuel_type || "Pertamax"
    );
    openModal("modal-edit-vehicle");
  };

  /**
   * @param {{ stationName?: string, fuelHint?: string }} [prefill]
   */
  const openFuelModal = (prefill = {}) => {
    if (!ensureAdminOrToast()) return;
    const active = getActiveVehicle();
    if (!active) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      openAddVehicleModal();
      return;
    }

    setModalError("modal-add-fuel", "");
    const telemetry = summarizeVehicleTelemetry(
      active,
      state.fuelLogs,
      state.maintenanceLogs,
      getLocalTodayIso()
    );

    const lastFuel = state.fuelLogs[0];
    const defaultFuel = resolveDefaultFuelOption(
      state.fuelPrices,
      prefill.fuelHint || lastFuel?.fuel_brand || active.fuel_type
    );
    const selectedProduct =
      defaultFuel?.product_name || lastFuel?.fuel_brand || active.fuel_type || "Pertamax";

    setInputValue("#fuel-date", getLocalTodayIso());
    setInputValue("#fuel-odometer", String(telemetry.currentOdometer || ""));
    renderFuelSelectOptions(
      /** @type {HTMLSelectElement | null} */ (qs("#fuel-brand")),
      state.fuelPrices,
      selectedProduct
    );

    const refPrice =
      lastFuel &&
      lastFuel.fuel_brand === selectedProduct &&
      Number(lastFuel.price_per_liter) > 0
        ? lastFuel.price_per_liter
        : defaultFuel?.price_per_liter || 0;

    setInputValue("#fuel-price", refPrice > 0 ? String(refPrice) : "");
    setInputValue("#fuel-total", "");

    const stationInput = /** @type {HTMLInputElement | null} */ (qs("#fuel-station"));
    if (stationInput) {
      if (prefill.stationName) {
        stationInput.value = prefill.stationName;
      } else if (!stationInput.value && lastFuel?.station_name) {
        stationInput.value = lastFuel.station_name;
      }
    }

    updateFuelLitersPreview();
    openModal("modal-add-fuel");
  };

  /**
   * @param {string} [preselectedRuleId]
   */
  const openMaintModalWithRule = (preselectedRuleId) => {
    if (!ensureAdminOrToast()) return;
    const active = getActiveVehicle();
    if (!active) {
      showToast("Tambahkan kendaraan terlebih dahulu.", "info");
      return;
    }

    setModalError("modal-add-maint", "");
    const telemetry = summarizeVehicleTelemetry(
      active,
      state.fuelLogs,
      state.maintenanceLogs,
      getLocalTodayIso()
    );

    const applicableRules = filterRulesByVehicleType(state.componentRules, active, "AUTO");
    renderMaintCategoryOptions(applicableRules, preselectedRuleId);

    const lastMaint = state.maintenanceLogs[0];
    setInputValue("#maint-date", getLocalTodayIso());
    setInputValue("#maint-odometer", String(telemetry.currentOdometer || ""));
    setInputValue("#maint-next-due", "");

    const workshopInput = /** @type {HTMLInputElement | null} */ (qs("#maint-workshop"));
    if (workshopInput && !workshopInput.value && lastMaint?.workshop_name) {
      workshopInput.value = lastMaint.workshop_name;
    }

    const titleInput = /** @type {HTMLInputElement | null} */ (
      qs('#form-add-maint input[name="title"]')
    );
    if (titleInput) {
      const rule = preselectedRuleId
        ? state.componentRules.find((r) => r.id === preselectedRuleId)
        : null;
      titleInput.value = rule ? rule.category_name : "";
    }

    updateMaintIntervalHint();
    openModal("modal-add-maint");
  };

  /**
   * @param {"tax" | "plate"} kind
   */
  const openPayTaxModal = (kind) => {
    if (!ensureAdminOrToast()) return;
    const vehicle = getActiveVehicle();
    if (!vehicle) return;

    setModalError("modal-pay-tax", "");
    const todayStr = getLocalTodayIso();
    const currentDue = kind === "plate" ? vehicle.plate_due_date : vehicle.tax_due_date;
    const nextDue = calculateNextTaxDueDate(currentDue, kind, todayStr);

    const titleEl = qs("#pay-tax-modal-title");
    const summaryEl = qs("#pay-tax-summary");
    const prevDueEl = qs("#pay-tax-prev-due");
    const recordCheckbox = /** @type {HTMLInputElement | null} */ (qs("#pay-tax-record-expense"));

    if (titleEl) {
      titleEl.textContent =
        kind === "plate"
          ? "Konfirmasi Perpanjangan Plat 5 Tahunan"
          : "Konfirmasi Pembayaran Pajak STNK";
    }
    if (summaryEl) {
      summaryEl.textContent = `${vehicle.name}${
        vehicle.plate_number ? ` (${vehicle.plate_number})` : ""
      }`;
    }
    if (prevDueEl) {
      prevDueEl.textContent = currentDue
        ? `Jatuh tempo sebelumnya: ${formatDateID(currentDue)} → Diperpanjang ke ${formatDateID(
            nextDue
          )}`
        : `Jatuh tempo berikutnya ditetapkan ke ${formatDateID(nextDue)}`;
    }

    setInputValue("#pay-tax-kind", kind);
    setInputValue("#pay-tax-date", todayStr);
    setInputValue("#pay-tax-next-due", nextDue);
    setInputValue("#pay-tax-cost", "");
    if (recordCheckbox) recordCheckbox.checked = true;
    qs("#pay-tax-expense-fields")?.classList.remove("hidden");

    openModal("modal-pay-tax");
  };

  // Button triggers
  qs("#btn-open-vehicle-modal")?.addEventListener("click", openAddVehicleModal);
  qs("#btn-empty-add-vehicle")?.addEventListener("click", openAddVehicleModal);
  qs("#btn-open-edit-vehicle-modal")?.addEventListener("click", openEditVehicleModal);
  qs("#btn-open-fuel-modal")?.addEventListener("click", () => openFuelModal());
  qs("#btn-open-maint-modal")?.addEventListener("click", () => openMaintModalWithRule());

  // Form submissions
  qs("#form-add-vehicle")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-add-vehicle",
      buttonSelector: "#btn-submit-vehicle",
      fallbackError: "Gagal menambahkan kendaraan.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData, form) => {
        const vehicleType =
          String(formData.get("vehicle_type") || "matic") === "bebek" ? "bebek" : "matic";
        const created = await createVehicle({
          name: String(formData.get("name") || ""),
          vehicle_type: vehicleType,
          plate_number: String(formData.get("plate_number") || ""),
          whatsapp_number: String(formData.get("whatsapp_number") || ""),
          fuel_type: String(formData.get("fuel_type") || "Pertamax"),
          tank_capacity_liters: parseNumericInput(formData.get("tank_capacity_liters"), 3.7),
          initial_odometer_km: parseNumericInput(formData.get("initial_odometer_km"), 0),
          tax_due_date: String(formData.get("tax_due_date") || "") || null,
          plate_due_date: String(formData.get("plate_due_date") || "") || null
        });

        form.reset();
        closeModal("modal-add-vehicle");
        await onVehicleCreated({ ...created, vehicle_type: created.vehicle_type || vehicleType });
        showToast(`Kendaraan "${created.name}" berhasil ditambahkan.`, "success");
      }
    })
  );

  qs("#form-edit-vehicle")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-edit-vehicle",
      buttonSelector: "#btn-submit-edit-vehicle",
      fallbackError: "Gagal memperbarui kendaraan.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData) => {
        const vehicle = getActiveVehicle();
        if (!vehicle) return;

        const vehicleType =
          String(formData.get("vehicle_type") || "matic") === "bebek" ? "bebek" : "matic";
        const telemetryBefore = summarizeVehicleTelemetry(
          vehicle,
          state.fuelLogs,
          state.maintenanceLogs,
          getLocalTodayIso()
        );

        const parsedInitialOdo = parseNumericInput(
          formData.get("initial_odometer_km"),
          Number(vehicle.initial_odometer_km ?? 0)
        );
        const parsedCurrentOdo = parseNumericInput(
          formData.get("current_odometer_km"),
          telemetryBefore.currentOdometer
        );

        if (
          !Number.isFinite(parsedInitialOdo) ||
          parsedInitialOdo < 0 ||
          !Number.isFinite(parsedCurrentOdo) ||
          parsedCurrentOdo < 0
        ) {
          throw new Error("Nilai odometer harus berupa angka valid (>= 0).");
        }
        if (parsedCurrentOdo < parsedInitialOdo) {
          throw new Error("Odometer Terkini tidak boleh lebih kecil dari Odometer Awal.");
        }

        const effectiveInitialOdo =
          parsedCurrentOdo > telemetryBefore.currentOdometer
            ? Math.max(parsedInitialOdo, parsedCurrentOdo)
            : parsedInitialOdo;

        const updated = await updateVehicle(vehicle.id, {
          name: String(formData.get("name") || "").trim(),
          vehicle_type: vehicleType,
          plate_number: String(formData.get("plate_number") || "").trim() || null,
          whatsapp_number: String(formData.get("whatsapp_number") || "").trim() || null,
          brand_model: String(formData.get("brand_model") || "").trim() || null,
          fuel_type: String(formData.get("fuel_type") || "Pertamax"),
          tank_capacity_liters: parseNumericInput(formData.get("tank_capacity_liters"), 3.7),
          initial_odometer_km: effectiveInitialOdo,
          tax_due_date: String(formData.get("tax_due_date") || "") || null,
          plate_due_date: String(formData.get("plate_due_date") || "") || null
        });

        const freshList = await listVehicles();
        state.vehicles = freshList.map((item) =>
          item.id === vehicle.id
            ? { ...item, ...updated, vehicle_type: updated.vehicle_type || vehicleType }
            : item
        );

        onVehicleUpdated();
        closeModal("modal-edit-vehicle");
        showToast(`Profil "${updated.name || vehicle.name}" berhasil diperbarui.`, "success");
      }
    })
  );

  qs("#form-add-fuel")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-add-fuel",
      buttonSelector: "#btn-submit-fuel",
      fallbackError: "Gagal menyimpan catatan BBM.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData, form) => {
        const loggedAt = String(formData.get("logged_at") || "");
        const payload = {
          vehicle_id: state.activeVehicleId,
          logged_at: loggedAt,
          odometer_km: parseNumericInput(formData.get("odometer_km"), 0),
          total_cost: parseNumericInput(formData.get("total_cost"), 0),
          price_per_liter: parseNumericInput(formData.get("price_per_liter"), 0),
          fuel_brand: String(formData.get("fuel_brand") || "Pertamax"),
          station_name: String(formData.get("station_name") || ""),
          is_full_tank: formData.get("is_full_tank") === "on",
          notes: String(formData.get("notes") || "")
        };

        const result = await saveOrQueue({
          kind: "fuel",
          payload,
          create: createFuelLog,
          loggedAt
        });

        form.reset();
        closeModal("modal-add-fuel");

        if (result.queued) {
          showToast(
            "Offline: catatan BBM disimpan di perangkat dan akan disinkronkan otomatis.",
            "info"
          );
          return;
        }

        await onDataChanged({ loggedAt });
        showToast("Catatan pengisian BBM berhasil disimpan.", "success");
      }
    })
  );

  qs("#form-add-maint")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-add-maint",
      buttonSelector: "#btn-submit-maint",
      fallbackError: "Gagal menyimpan catatan servis.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData, form) => {
        const nextDueKm = parseNumericInput(formData.get("next_due_km"), 0);
        const loggedAt = String(formData.get("logged_at") || "");
        const payload = {
          vehicle_id: state.activeVehicleId,
          logged_at: loggedAt,
          odometer_km: parseNumericInput(formData.get("odometer_km"), 0),
          category: String(formData.get("category") || "other"),
          title: String(formData.get("title") || ""),
          workshop_name: String(formData.get("workshop_name") || ""),
          total_cost: parseNumericInput(formData.get("total_cost"), 0),
          next_due_km: nextDueKm > 0 ? nextDueKm : null,
          notes: String(formData.get("notes") || "")
        };

        const result = await saveOrQueue({
          kind: "maintenance",
          payload,
          create: createMaintenanceLog,
          loggedAt
        });

        form.reset();
        closeModal("modal-add-maint");

        if (result.queued) {
          showToast(
            "Offline: catatan servis disimpan di perangkat dan akan disinkronkan otomatis.",
            "info"
          );
          return;
        }

        await onDataChanged({ loggedAt });
        showToast("Catatan servis berhasil disimpan.", "success");
      }
    })
  );

  qs("#form-pay-tax")?.addEventListener(
    "submit",
    createModalSubmitHandler({
      modalId: "modal-pay-tax",
      buttonSelector: "#btn-submit-pay-tax",
      fallbackError: "Gagal menyimpan pembayaran pajak.",
      guard: ensureAdminOrToast,
      onSubmit: async (formData) => {
        const vehicle = getActiveVehicle();
        if (!vehicle) return;

        const kind = String(formData.get("kind") || "tax") === "plate" ? "plate" : "tax";
        const paidAt = String(formData.get("paid_at") || getLocalTodayIso());
        const nextDueDate = String(formData.get("next_due_date") || "").trim();
        const recordExpense = formData.get("record_expense") === "on";
        const totalCost = parseNumericInput(formData.get("total_cost"), 0);
        const channel = String(formData.get("channel") || "").trim();

        if (!nextDueDate) {
          throw new Error("Tanggal jatuh tempo baru wajib diisi.");
        }

        const vehicleUpdates =
          kind === "plate" ? { plate_due_date: nextDueDate } : { tax_due_date: nextDueDate };

        const updatedVehicle = await updateVehicle(vehicle.id, vehicleUpdates);
        state.vehicles = state.vehicles.map((item) =>
          item.id === vehicle.id ? { ...item, ...updatedVehicle } : item
        );

        if (recordExpense && totalCost > 0) {
          const telemetry = summarizeVehicleTelemetry(
            updatedVehicle,
            state.fuelLogs,
            state.maintenanceLogs,
            getLocalTodayIso()
          );
          const label =
            kind === "plate"
              ? "Perpanjangan STNK & Ganti Plat 5 Tahunan"
              : "Pembayaran Pajak Tahunan (STNK)";

          await createMaintenanceLog({
            vehicle_id: vehicle.id,
            logged_at: paidAt,
            odometer_km: telemetry.currentOdometer,
            category: "other",
            title: label,
            workshop_name: channel || "Samsat / SIGNAL",
            total_cost: totalCost,
            next_due_km: null,
            notes: `Jatuh tempo diperpanjang s.d. ${formatDateID(nextDueDate)}`
          });
        }

        closeModal("modal-pay-tax");
        await onDataChanged();
        showToast(
          kind === "plate"
            ? `Perpanjangan plat 5 tahunan dicatat s.d. ${formatDateID(nextDueDate)}.`
            : `Pajak STNK lunas! Jatuh tempo baru: ${formatDateID(nextDueDate)}.`,
          "success"
        );
      }
    })
  );

  return { openFuelModal, openMaintModalWithRule, openPayTaxModal };
}
