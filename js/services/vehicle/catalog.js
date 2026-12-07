import { getSupabaseClient } from "../supabase-client.js";
import { unwrap } from "./shared.js";

/**
 * Read-only reference data: fuel prices and component rule catalog.
 *
 * @module services/vehicle/catalog
 */

/**
 * @returns {Promise<import("../../types.js").FuelPriceOption[]>}
 */
export async function listFuelPrices() {
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase
      .from("fuel_prices")
      .select("*")
      .order("brand", { ascending: true })
      .order("price_per_liter", { ascending: true })
  );
  return data || [];
}

/**
 * @returns {Promise<import("../../types.js").VehicleComponentRule[]>}
 */
export async function listVehicleComponentRules() {
  const supabase = await getSupabaseClient();
  const data = await unwrap(
    supabase
      .from("vehicle_component_rules")
      .select("*")
      .order("badge_label", { ascending: true })
      .order("category_name", { ascending: true })
  );
  return data || [];
}
