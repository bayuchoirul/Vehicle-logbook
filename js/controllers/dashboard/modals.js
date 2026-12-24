import { registerFuelDialog } from "./dialogs/fuel-dialog.js";
import { registerMaintDialog } from "./dialogs/maint-dialog.js";
import { registerTaxDialog } from "./dialogs/tax-dialog.js";
import { registerTripDialog } from "./dialogs/trip-dialog.js";
import { registerVehicleDialogs } from "./dialogs/vehicle-dialogs.js";

/**
 * Dashboard dialog registry. Each dialog owns its own module in `./dialogs/`;
 * this file only wires them together and exposes the openers.
 *
 * @module controllers/dashboard/modals
 */

export { updateFuelLitersPreview } from "./dialogs/shared.js";

/**
 * Registers modal openers and form submit handlers for dashboard CRUD actions.
 *
 * @param {import("./dialogs/shared.js").DashboardDialogContext} ctx
 */
export function registerDashboardModals(ctx) {
  const vehicleDialogs = registerVehicleDialogs(ctx);
  const fuelDialog = registerFuelDialog(ctx, {
    openAddVehicleModal: vehicleDialogs.openAddVehicleModal
  });
  const maintDialog = registerMaintDialog(ctx, {
    openAddVehicleModal: vehicleDialogs.openAddVehicleModal
  });
  const taxDialog = registerTaxDialog(ctx);
  const tripDialog = registerTripDialog(ctx, {
    openAddVehicleModal: vehicleDialogs.openAddVehicleModal
  });

  return {
    openFuelModal: fuelDialog.openFuelModal,
    openMaintModalWithRule: maintDialog.openMaintModalWithRule,
    openPayTaxModal: taxDialog.openPayTaxModal,
    openTripModal: tripDialog.openTripModal
  };
}
