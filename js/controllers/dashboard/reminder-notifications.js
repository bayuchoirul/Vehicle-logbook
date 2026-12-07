import {
  buildReminderNotifications,
  notifyDueReminders
} from "../../services/notification-service.js";
import { summarizeTaxReminders, summarizeVehicleTelemetry } from "../../utils/metrics.js";
import { resolveOilChangeReminder } from "../../utils/oil-reminder.js";
import { summarizeRuleServiceReminders } from "../../utils/service-reminders.js";

/**
 * Builds the browser notifications for the active vehicle from the same reminder
 * data the dashboard renders, so both stay in sync.
 *
 * @module controllers/dashboard/reminder-notifications
 */

/**
 * @param {{
 *   vehicle: import("../../types.js").Vehicle | null,
 *   componentRules: import("../../types.js").VehicleComponentRule[],
 *   fuelLogs: import("../../types.js").FuelLog[],
 *   maintenanceLogs: import("../../types.js").MaintenanceLog[],
 *   todayIso: string
 * }} params
 * @returns {number} jumlah notifikasi yang ditampilkan
 */
export function notifyDashboardReminders({
  vehicle,
  componentRules,
  fuelLogs,
  maintenanceLogs,
  todayIso
}) {
  if (!vehicle) return 0;

  const telemetry = summarizeVehicleTelemetry(vehicle, fuelLogs, maintenanceLogs, todayIso);

  const serviceRows = summarizeRuleServiceReminders({
    rules: componentRules,
    maintenanceLogs,
    fuelLogs,
    vehicle,
    runningOdo: telemetry.currentOdometer,
    initialOdo: Number(vehicle.initial_odometer_km ?? 0),
    todayIso
  });

  return notifyDueReminders(
    buildReminderNotifications({
      oilReminder: resolveOilChangeReminder({
        vehicle,
        maintenanceLogs,
        todayIso,
        intervalMonths: vehicle.oil_change_interval_months
      }),
      serviceRows,
      taxItems: summarizeTaxReminders(vehicle, todayIso, maintenanceLogs),
      vehicleName: vehicle.name
    }),
    { todayIso }
  );
}
