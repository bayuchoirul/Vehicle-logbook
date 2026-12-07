import { getLocalTodayIso } from "../../../utils/date.js";

const ENDPOINT = "/api/fuel-consumption";

/**
 * Client for the Python analytics endpoint.
 *
 * @module controllers/dashboard/fuel-consumption/api
 */

/**
 * Requests the Python analytics endpoint.
 *
 * @param {{
 *   vehicle: import("../../../types.js").Vehicle | null,
 *   fuelLogs: import("../../../types.js").FuelLog[],
 *   today?: string
 * }} params
 * @returns {Promise<any>}
 */
export async function requestFuelConsumption({ vehicle, fuelLogs, today = getLocalTodayIso() }) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fuelLogs, vehicle, today })
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status}${detail ? `: ${detail.slice(0, 120)}` : ""}`);
  }

  return response.json();
}
