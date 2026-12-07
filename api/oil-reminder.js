import {
  buildOilReminderMessage,
  normalizeWhatsAppNumber,
  resolveOilChangeReminder,
  shouldSendOilReminder
} from "../js/utils/oil-reminder.js";
import { extractIsoDate, getLocalTodayIso } from "../js/utils/date.js";
import { readConfig } from "../js/server/reminder-config.js";
import { sendTelegram, sendWhatsApp } from "../js/server/reminder-channels.js";
import {
  fetchOilChangeLogs,
  fetchVehicles,
  getLastDispatch,
  groupLogsByVehicle,
  recordDispatch
} from "../js/server/supabase-rest.js";

/**
 * Daily cron endpoint: checks every vehicle's monthly oil schedule and sends
 * the H-3 reminder once per due date, per channel.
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
