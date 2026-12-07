import { REMINDER_KIND } from "./reminder-config.js";

/**
 * Minimal Supabase REST access for the reminder cron (service-role key).
 *
 * @module server/supabase-rest
 */

/**
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @returns {Record<string, string>}
 */
function supabaseHeaders(config) {
  return {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    Accept: "application/json"
  };
}

/**
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @param {string} path
 * @returns {Promise<any>}
 */
async function supabaseGet(config, path) {
  const res = await fetch(`${config.supabaseUrl}/rest/v1/${path}`, {
    method: "GET",
    headers: supabaseHeaders(config)
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Supabase ${res.status}: ${detail.slice(0, 200)}`);
  }
  return res.json();
}

/**
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @returns {Promise<any[]>}
 */
export async function fetchVehicles(config) {
  const rows = await supabaseGet(
    config,
    "vehicles?select=id,name,plate_number,whatsapp_number,telegram_chat_id,oil_change_interval_months&order=created_at.asc"
  );
  return Array.isArray(rows) ? rows : [];
}

/**
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @returns {Promise<any[]>}
 */
export async function fetchOilChangeLogs(config) {
  const rows = await supabaseGet(
    config,
    "maintenance_logs?select=id,vehicle_id,logged_at,odometer_km,category,title&or=(category.eq.oil_change,title.ilike.*oli*)&order=logged_at.desc"
  );
  return Array.isArray(rows) ? rows : [];
}

/**
 * @param {any[]} logs
 * @returns {Map<string, any[]>}
 */
export function groupLogsByVehicle(logs) {
  /** @type {Map<string, any[]>} */
  const grouped = new Map();
  for (const log of logs) {
    const vehicleId = String(log?.vehicle_id || "");
    if (!vehicleId) continue;
    const list = grouped.get(vehicleId) || [];
    list.push(log);
    grouped.set(vehicleId, list);
  }
  return grouped;
}

/**
 * Reads the most recent dispatch for a due date so the cron can tell which
 * escalation stage already went out.
 *
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @param {string} vehicleId
 * @param {string} dueDate
 * @param {string} channel
 * @returns {Promise<{ stage: string | null, sentAt: string | null }>}
 */
export async function getLastDispatch(config, vehicleId, dueDate, channel) {
  const rows = await supabaseGet(
    config,
    `reminder_dispatch_log?select=stage,sent_at&vehicle_id=eq.${encodeURIComponent(
      vehicleId
    )}&reminder_kind=eq.${REMINDER_KIND}&due_date=eq.${encodeURIComponent(
      dueDate
    )}&channel=eq.${encodeURIComponent(channel)}&status=eq.sent&order=sent_at.desc&limit=1`
  );

  const row = Array.isArray(rows) ? rows[0] : null;
  return {
    stage: row?.stage ? String(row.stage) : null,
    sentAt: row?.sent_at ? String(row.sent_at) : null
  };
}

/**
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @param {{
 *   vehicleId: string,
 *   dueDate: string,
 *   stage: string,
 *   message: string,
 *   provider: string,
 *   channel: string
 * }} entry
 * @returns {Promise<void>}
 */
export async function recordDispatch(
  config,
  { vehicleId, dueDate, stage, message, provider, channel }
) {
  const res = await fetch(`${config.supabaseUrl}/rest/v1/reminder_dispatch_log`, {
    method: "POST",
    headers: {
      ...supabaseHeaders(config),
      "Content-Type": "application/json",
      Prefer: "return=minimal,resolution=merge-duplicates"
    },
    body: JSON.stringify({
      vehicle_id: vehicleId,
      reminder_kind: REMINDER_KIND,
      due_date: dueDate,
      stage,
      channel,
      status: "sent",
      provider,
      message
    })
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Gagal mencatat pengingat: HTTP ${res.status} ${detail.slice(0, 200)}`);
  }
}
