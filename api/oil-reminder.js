import {
  buildOilReminderMessage,
  normalizeWhatsAppNumber,
  resolveOilChangeReminder,
  shouldSendOilReminder
} from "../js/utils/oil-reminder.js";
import { extractIsoDate, getLocalTodayIso } from "../js/utils/date.js";

const DEFAULT_LEAD_DAYS = 3;
const DEFAULT_OVERDUE_REPEAT_DAYS = 3;
const REMINDER_KIND = "oil_change";

/**
 * @returns {{
 *   supabaseUrl: string,
 *   serviceRoleKey: string,
 *   cronSecret: string,
 *   provider: string,
 *   fonnteToken: string,
 *   callMeBotApiKey: string,
 *   telegramBotToken: string,
 *   telegramChatId: string,
 *   leadDays: number,
 *   overdueRepeatDays: number
 * }}
 */
function readConfig() {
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

/**
 * @param {ReturnType<typeof readConfig>} config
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
 * @param {ReturnType<typeof readConfig>} config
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
 * @param {ReturnType<typeof readConfig>} config
 * @returns {Promise<any[]>}
 */
async function fetchVehicles(config) {
  const rows = await supabaseGet(
    config,
    "vehicles?select=id,name,plate_number,whatsapp_number,telegram_chat_id,oil_change_interval_months&order=created_at.asc"
  );
  return Array.isArray(rows) ? rows : [];
}

/**
 * @param {ReturnType<typeof readConfig>} config
 * @returns {Promise<any[]>}
 */
async function fetchOilChangeLogs(config) {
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
function groupLogsByVehicle(logs) {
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
 * @param {ReturnType<typeof readConfig>} config
 * @param {string} vehicleId
 * @param {string} dueDate
 * @param {string} channel
 * @returns {Promise<{ stage: string | null, sentAt: string | null }>}
 */
async function getLastDispatch(config, vehicleId, dueDate, channel) {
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
 * @param {ReturnType<typeof readConfig>} config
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
async function recordDispatch(config, { vehicleId, dueDate, stage, message, provider, channel }) {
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

/**
 * @param {ReturnType<typeof readConfig>} config
 * @param {string} target
 * @param {string} message
 * @returns {Promise<{ ok: boolean, status: string, error?: string }>}
 */
async function sendWhatsApp(config, target, message) {
  if (config.provider === "callmebot") {
    if (!config.callMeBotApiKey) {
      return {
        ok: false,
        status: "not_configured",
        error: "WHATSAPP_CALLMEBOT_APIKEY belum diisi."
      };
    }

    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
      `+${target}`
    )}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(config.callMeBotApiKey)}`;

    try {
      const res = await fetch(url);
      const detail = await res.text();
      if (!res.ok) {
        return {
          ok: false,
          status: "failed",
          error: `CallMeBot HTTP ${res.status}: ${detail.slice(0, 200)}`
        };
      }
      return { ok: true, status: "sent" };
    } catch (err) {
      return {
        ok: false,
        status: "failed",
        error: err instanceof Error ? err.message : "Gagal menghubungi CallMeBot."
      };
    }
  }

  if (!config.fonnteToken) {
    return {
      ok: false,
      status: "not_configured",
      error: "WHATSAPP_API_TOKEN (Fonnte) belum diisi."
    };
  }

  try {
    const res = await fetch("https://api.fonnte.com/send", {
      method: "POST",
      headers: {
        Authorization: config.fonnteToken,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ target, message, countryCode: "62" }).toString()
    });

    const detail = await res.text();
    /** @type {any} */
    let payload = null;
    try {
      payload = JSON.parse(detail);
    } catch {
      payload = null;
    }

    const rejected = payload?.status === false || payload?.status === "false";
    if (!res.ok || rejected) {
      return {
        ok: false,
        status: "failed",
        error: `Fonnte: ${payload?.reason || detail.slice(0, 200) || `HTTP ${res.status}`}`
      };
    }

    return { ok: true, status: "sent" };
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      error: err instanceof Error ? err.message : "Gagal menghubungi Fonnte."
    };
  }
}

/**
 * @param {ReturnType<typeof readConfig>} config
 * @param {string} chatId
 * @param {string} message
 * @returns {Promise<{ ok: boolean, status: string, error?: string }>}
 */
async function sendTelegram(config, chatId, message) {
  if (!config.telegramBotToken) {
    return {
      ok: false,
      status: "not_configured",
      error: "TELEGRAM_BOT_TOKEN belum diisi."
    };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          disable_web_page_preview: true
        })
      }
    );

    const detail = await res.text();
    /** @type {any} */
    let payload = null;
    try {
      payload = JSON.parse(detail);
    } catch {
      payload = null;
    }

    if (!res.ok || payload?.ok === false) {
      return {
        ok: false,
        status: "failed",
        error: `Telegram: ${payload?.description || detail.slice(0, 200) || `HTTP ${res.status}`}`
      };
    }

    return { ok: true, status: "sent" };
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      error: err instanceof Error ? err.message : "Gagal menghubungi Telegram."
    };
  }
}

/**
 * Daily cron endpoint: checks every vehicle's monthly oil schedule and sends
 * the H-3 WhatsApp reminder once per due date.
 *
 * GET /api/oil-reminder            -> send due reminders
 * GET /api/oil-reminder?preview=1  -> compute schedules without sending
 *
 * @param {any} req
 * @param {any} res
 */
export default async function handler(req, res) {
  const method = String(req?.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "POST") {
    res.setHeader?.("Allow", "GET, POST");
    res.status(405).json({ error: "Metode tidak diizinkan." });
    return;
  }

  const config = readConfig();

  if (config.cronSecret) {
    const auth = String(req?.headers?.authorization || req?.headers?.Authorization || "");
    if (auth !== `Bearer ${config.cronSecret}`) {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }
  }

  if (!config.supabaseUrl || !config.serviceRoleKey) {
    res.status(500).json({
      error:
        "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi untuk menjalankan pengingat oli."
    });
    return;
  }

  const todayIso = extractIsoDate(req?.query?.today) || getLocalTodayIso();
  const preview = String(req?.query?.preview ?? "") === "1";
  const dryRun = preview || String(req?.query?.dry_run ?? "") === "1";

  try {
    const [vehicles, logs] = await Promise.all([
      fetchVehicles(config),
      fetchOilChangeLogs(config)
    ]);
    const logsByVehicle = groupLogsByVehicle(logs);

    /** @type {any[]} */
    const results = [];

    for (const vehicle of vehicles) {
      const reminder = resolveOilChangeReminder({
        vehicle,
        maintenanceLogs: logsByVehicle.get(String(vehicle.id)) || [],
        todayIso,
        intervalMonths: vehicle.oil_change_interval_months,
        leadDays: config.leadDays
      });

      /** @type {any} */
      const entry = {
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        dueDate: reminder.dueDate,
        reminderDate: reminder.reminderDate,
        daysUntilDue: reminder.daysUntilDue,
        stage: reminder.stage,
        status: reminder.status,
        shouldNotify: reminder.shouldNotify,
        action: "skipped"
      };

      if (!reminder.hasHistory) {
        entry.action = "no-history";
        results.push(entry);
        continue;
      }

      if (!reminder.stage) {
        entry.action = "not-due";
        results.push(entry);
        continue;
      }

      /** @type {{ channel: string, target: string }[]} */
      const channels = [];

      const whatsappTarget = normalizeWhatsAppNumber(vehicle.whatsapp_number);
      if (whatsappTarget) channels.push({ channel: "whatsapp", target: whatsappTarget });

      const telegramTarget = String(
        vehicle.telegram_chat_id || config.telegramChatId || ""
      ).trim();
      if (telegramTarget) channels.push({ channel: "telegram", target: telegramTarget });

      if (!channels.length) {
        entry.action = "no-channel";
        results.push(entry);
        continue;
      }

      const message = buildOilReminderMessage({ vehicle, reminder, todayIso });
      entry.message = message;
      entry.channels = [];

      for (const { channel, target } of channels) {
        /** @type {any} */
        const channelEntry = { channel, action: "skipped" };

        const lastDispatch = await getLastDispatch(
          config,
          String(vehicle.id),
          reminder.dueDate,
          channel
        );
        channelEntry.lastStage = lastDispatch.stage;

        if (
          !shouldSendOilReminder({
            stage: reminder.stage,
            daysUntilDue: reminder.daysUntilDue,
            lastSentStage: /** @type {any} */ (lastDispatch.stage),
            lastSentAtIso: lastDispatch.sentAt,
            todayIso,
            repeatDays: config.overdueRepeatDays
          })
        ) {
          channelEntry.action = "already-sent";
          entry.channels.push(channelEntry);
          continue;
        }

        if (dryRun) {
          channelEntry.action = "preview";
          entry.channels.push(channelEntry);
          continue;
        }

        const sendResult =
          channel === "telegram"
            ? await sendTelegram(config, target, message)
            : await sendWhatsApp(config, target, message);

        channelEntry.provider = channel === "telegram" ? "telegram" : config.provider;
        channelEntry.sendStatus = sendResult.status;

        if (!sendResult.ok) {
          channelEntry.action = "failed";
          channelEntry.error = sendResult.error;
          entry.channels.push(channelEntry);
          continue;
        }

        try {
          await recordDispatch(config, {
            vehicleId: String(vehicle.id),
            dueDate: reminder.dueDate,
            stage: String(reminder.stage),
            message,
            provider: channelEntry.provider,
            channel
          });
          channelEntry.action = "sent";
        } catch (err) {
          channelEntry.action = "sent";
          channelEntry.recordError =
            err instanceof Error ? err.message : "Gagal mencatat pengingat.";
        }

        entry.channels.push(channelEntry);
      }

      const channelActions = entry.channels.map((/** @type {any} */ item) => item.action);
      entry.action = channelActions.includes("sent")
        ? "sent"
        : channelActions.includes("preview")
          ? "preview"
          : channelActions.includes("failed")
            ? "failed"
            : "already-sent";

      const firstChannel = entry.channels[0];
      entry.lastStage = firstChannel?.lastStage ?? null;
      entry.sendStatus = firstChannel?.sendStatus;
      entry.provider = firstChannel?.provider;
      entry.error = entry.channels.find((/** @type {any} */ item) => item.error)?.error;

      results.push(entry);
    }

    res.status(200).json({
      ok: true,
      today: todayIso,
      dryRun,
      provider: config.provider,
      checked: vehicles.length,
      sent: results.filter((item) => item.action === "sent").length,
      results
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Gagal memproses pengingat oli."
    });
  }
}
