/**
 * Outbound reminder channels: WhatsApp (Fonnte / CallMeBot) and Telegram.
 *
 * @module server/reminder-channels
 */

/**
 * @typedef {{ ok: boolean, status: string, error?: string }} SendResult
 */

/**
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @param {string} target
 * @param {string} message
 * @returns {Promise<SendResult>}
 */
export async function sendWhatsApp(config, target, message) {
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
 * @param {import("./reminder-config.js").ReminderConfig} config
 * @param {string} chatId
 * @param {string} message
 * @returns {Promise<SendResult>}
 */
export async function sendTelegram(config, chatId, message) {
  if (!config.telegramBotToken) {
    return {
      ok: false,
      status: "not_configured",
      error: "TELEGRAM_BOT_TOKEN belum diisi."
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        disable_web_page_preview: true
      })
    });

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
