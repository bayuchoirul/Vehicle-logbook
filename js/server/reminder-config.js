/**
 * Environment configuration for the oil reminder cron.
 *
 * @module server/reminder-config
 */

const DEFAULT_LEAD_DAYS = 3;
const DEFAULT_OVERDUE_REPEAT_DAYS = 3;
export const REMINDER_KIND = "oil_change";

/**
 * @typedef {Object} ReminderConfig
 * @property {string} supabaseUrl
 * @property {string} serviceRoleKey
 * @property {string} cronSecret
 * @property {string} provider
 * @property {string} fonnteToken
 * @property {string} callMeBotApiKey
 * @property {string} telegramBotToken
 * @property {string} telegramChatId
 * @property {number} leadDays
 * @property {number} overdueRepeatDays
 */

/**
 * @returns {ReminderConfig}
 */
export function readConfig() {
  const parsedLead = Number(process.env.OIL_REMINDER_LEAD_DAYS ?? DEFAULT_LEAD_DAYS);
  const parsedRepeat = Number(
    process.env.OIL_REMINDER_OVERDUE_REPEAT_DAYS ?? DEFAULT_OVERDUE_REPEAT_DAYS
  );
  return {
    supabaseUrl: String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""),
    serviceRoleKey: String(process.env.SUPABASE_SERVICE_ROLE_KEY || ""),
    cronSecret: String(process.env.CRON_SECRET || ""),
    provider: String(process.env.WHATSAPP_PROVIDER || "fonnte").trim().toLowerCase(),
    fonnteToken: String(process.env.WHATSAPP_API_TOKEN || process.env.FONNTE_TOKEN || ""),
    callMeBotApiKey: String(process.env.WHATSAPP_CALLMEBOT_APIKEY || ""),
    telegramBotToken: String(process.env.TELEGRAM_BOT_TOKEN || ""),
    telegramChatId: String(process.env.TELEGRAM_CHAT_ID || ""),
    leadDays:
      Number.isFinite(parsedLead) && parsedLead >= 0 ? Math.round(parsedLead) : DEFAULT_LEAD_DAYS,
    overdueRepeatDays:
      Number.isFinite(parsedRepeat) && parsedRepeat >= 1
        ? Math.round(parsedRepeat)
        : DEFAULT_OVERDUE_REPEAT_DAYS
  };
}
