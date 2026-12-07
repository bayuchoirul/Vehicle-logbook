import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/oil-reminder.js";

const ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
  "WHATSAPP_PROVIDER",
  "WHATSAPP_API_TOKEN",
  "FONNTE_TOKEN",
  "WHATSAPP_CALLMEBOT_APIKEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "OIL_REMINDER_LEAD_DAYS"
];

const SUPABASE_ENV = {
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key"
};

function resetEnv(vars = {}) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, vars);
}

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

function jsonResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload)
  };
}

/**
 * @param {{
 *   vehicles: any[],
 *   logs: any[],
 *   dispatchRows?: any[],
 *   onSend?: (body: string) => void,
 *   onDispatch?: (row: any) => void
 * }} params
 */
function installFetch({ vehicles, logs, dispatchRows = [], onSend, onDispatch }) {
  globalThis.fetch = /** @type {any} */ (async (url, init = {}) => {
    const target = String(url);

    if (target.includes("/rest/v1/vehicles")) return jsonResponse(vehicles);
    if (target.includes("/rest/v1/maintenance_logs")) return jsonResponse(logs);

    if (target.includes("/rest/v1/reminder_dispatch_log")) {
      if (String(init.method || "GET").toUpperCase() === "POST") {
        onDispatch?.(JSON.parse(String(init.body || "{}")));
        return jsonResponse(null);
      }
      return jsonResponse(dispatchRows);
    }

    if (target.includes("api.fonnte.com")) {
      onSend?.(String(init.body || ""));
      return jsonResponse({ status: true, process: "pending" });
    }

    if (target.includes("api.callmebot.com")) {
      onSend?.(target);
      return jsonResponse("ok");
    }

    if (target.includes("api.telegram.org")) {
      onSend?.(String(init.body || ""));
      return jsonResponse({ ok: true, result: { message_id: 1 } });
    }

    throw new Error(`Unexpected fetch: ${target}`);
  });
}

const vehicle = {
  id: "v1",
  name: "Vario 110",
  plate_number: "B 1234 XYZ",
  whatsapp_number: "081234567890",
  oil_change_interval_months: 1
};

const oilLog = {
  id: "m1",
  vehicle_id: "v1",
  logged_at: "2026-12-01",
  odometer_km: 12000,
  category: "oil_change",
  title: "Ganti Oli Mesin"
};

test("oil-reminder handler rejects unsupported methods with 405", async () => {
  const res = createMockRes();
  await handler({ method: "PUT", query: {} }, res);

  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "GET, POST");
  assert.equal(res.body.error, "Metode tidak diizinkan.");
});

test("oil-reminder handler enforces CRON_SECRET when configured", async () => {
  resetEnv({ ...SUPABASE_ENV, CRON_SECRET: "rahasia" });

  const res = createMockRes();
  await handler({ method: "GET", query: {}, headers: { authorization: "Bearer salah" } }, res);

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, "Unauthorized.");
});

test("oil-reminder handler reports missing Supabase service credentials", async () => {
  resetEnv({});

  const res = createMockRes();
  await handler({ method: "GET", query: {}, headers: {} }, res);

  assert.equal(res.statusCode, 500);
  assert.match(res.body.error, /SUPABASE_SERVICE_ROLE_KEY/);
});

test("preview computes the H-3 schedule without sending WhatsApp", async () => {
  resetEnv(SUPABASE_ENV);
  const originalFetch = globalThis.fetch;
  let sendCalls = 0;

  try {
    installFetch({
      vehicles: [vehicle],
      logs: [oilLog],
      onSend: () => {
        sendCalls += 1;
      }
    });

    const res = createMockRes();
    await handler(
      { method: "GET", query: { preview: "1", today: "2026-12-29" }, headers: {} },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.dryRun, true);
    assert.equal(res.body.sent, 0);
    assert.equal(res.body.results[0].action, "preview");
    assert.equal(res.body.results[0].dueDate, "2027-01-01");
    assert.equal(res.body.results[0].reminderDate, "2026-12-29");
    assert.equal(res.body.results[0].status, "due-soon");
    assert.match(res.body.results[0].message, /Status: H-3/);
    assert.equal(sendCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron sends the H-3 WhatsApp reminder once and records the dispatch", async () => {
  resetEnv({ ...SUPABASE_ENV, WHATSAPP_PROVIDER: "fonnte", WHATSAPP_API_TOKEN: "token-abc" });
  const originalFetch = globalThis.fetch;
  const sentBodies = [];
  const dispatches = [];

  try {
    installFetch({
      vehicles: [vehicle],
      logs: [oilLog],
      onSend: (body) => sentBodies.push(body),
      onDispatch: (row) => dispatches.push(row)
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-29" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 1);
    assert.equal(res.body.results[0].action, "sent");
    assert.equal(res.body.results[0].sendStatus, "sent");

    assert.equal(sentBodies.length, 1);
    const params = new URLSearchParams(sentBodies[0]);
    assert.equal(params.get("target"), "6281234567890");
    assert.match(String(params.get("message")), /Jadwal ganti berikutnya: 01 Jan 2027/);

    assert.equal(dispatches.length, 1);
    assert.equal(dispatches[0].vehicle_id, "v1");
    assert.equal(dispatches[0].reminder_kind, "oil_change");
    assert.equal(dispatches[0].due_date, "2027-01-01");
    assert.equal(dispatches[0].stage, "h3");
    assert.equal(dispatches[0].status, "sent");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron skips a reminder already recorded for the same due date", async () => {
  resetEnv({ ...SUPABASE_ENV, WHATSAPP_PROVIDER: "fonnte", WHATSAPP_API_TOKEN: "token-abc" });
  const originalFetch = globalThis.fetch;
  let sendCalls = 0;

  try {
    installFetch({
      vehicles: [vehicle],
      logs: [oilLog],
      dispatchRows: [{ stage: "h3", sent_at: "2026-12-29T01:00:00+00:00" }],
      onSend: () => {
        sendCalls += 1;
      }
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-29" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 0);
    assert.equal(res.body.results[0].action, "already-sent");
    assert.equal(res.body.results[0].lastStage, "h3");
    assert.equal(sendCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron escalates to the next stage when only H-3 was sent", async () => {
  resetEnv({ ...SUPABASE_ENV, WHATSAPP_PROVIDER: "fonnte", WHATSAPP_API_TOKEN: "token-abc" });
  const originalFetch = globalThis.fetch;
  const dispatches = [];

  try {
    installFetch({
      vehicles: [vehicle],
      logs: [oilLog],
      dispatchRows: [{ stage: "h3", sent_at: "2026-12-29T01:00:00+00:00" }],
      onDispatch: (row) => dispatches.push(row)
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-31" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 1);
    assert.equal(res.body.results[0].stage, "h1");
    assert.equal(res.body.results[0].action, "sent");
    assert.equal(dispatches[0].stage, "h1");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron repeats an overdue reminder only after the repeat window", async () => {
  resetEnv({ ...SUPABASE_ENV, WHATSAPP_PROVIDER: "fonnte", WHATSAPP_API_TOKEN: "token-abc" });
  const originalFetch = globalThis.fetch;

  try {
    installFetch({
      vehicles: [vehicle],
      logs: [oilLog],
      dispatchRows: [{ stage: "overdue", sent_at: "2027-01-03T01:00:00+00:00" }]
    });

    const tooSoon = createMockRes();
    await handler({ method: "GET", query: { today: "2027-01-04" }, headers: {} }, tooSoon);
    assert.equal(tooSoon.body.results[0].action, "already-sent");

    const dueAgain = createMockRes();
    await handler({ method: "GET", query: { today: "2027-01-06" }, headers: {} }, dueAgain);
    assert.equal(dueAgain.body.results[0].action, "sent");
    assert.equal(dueAgain.body.results[0].stage, "overdue");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron does nothing before the H-3 window", async () => {
  resetEnv({ ...SUPABASE_ENV, WHATSAPP_PROVIDER: "fonnte", WHATSAPP_API_TOKEN: "token-abc" });
  const originalFetch = globalThis.fetch;

  try {
    installFetch({ vehicles: [vehicle], logs: [oilLog] });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-06" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 0);
    assert.equal(res.body.results[0].action, "not-due");
    assert.equal(res.body.results[0].daysUntilDue, 26);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron skips vehicles without any reminder channel", async () => {
  resetEnv({ ...SUPABASE_ENV, WHATSAPP_PROVIDER: "fonnte", WHATSAPP_API_TOKEN: "token-abc" });
  const originalFetch = globalThis.fetch;

  try {
    installFetch({
      vehicles: [{ ...vehicle, whatsapp_number: "" }],
      logs: [oilLog]
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-29" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.results[0].action, "no-channel");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron sends through Telegram when the vehicle has a chat id", async () => {
  resetEnv({ ...SUPABASE_ENV, TELEGRAM_BOT_TOKEN: "bot-token" });
  const originalFetch = globalThis.fetch;
  const sentBodies = [];
  const dispatches = [];

  try {
    installFetch({
      vehicles: [{ ...vehicle, whatsapp_number: "", telegram_chat_id: "123456" }],
      logs: [oilLog],
      onSend: (body) => sentBodies.push(body),
      onDispatch: (row) => dispatches.push(row)
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-29" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 1);
    assert.equal(res.body.results[0].action, "sent");
    assert.equal(res.body.results[0].channels[0].channel, "telegram");

    assert.equal(sentBodies.length, 1);
    const payload = JSON.parse(sentBodies[0]);
    assert.equal(payload.chat_id, "123456");
    assert.match(payload.text, /Jadwal ganti berikutnya: 01 Jan 2027/);

    assert.equal(dispatches.length, 1);
    assert.equal(dispatches[0].channel, "telegram");
    assert.equal(dispatches[0].provider, "telegram");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron fans out to WhatsApp and Telegram and records each channel", async () => {
  resetEnv({
    ...SUPABASE_ENV,
    WHATSAPP_PROVIDER: "fonnte",
    WHATSAPP_API_TOKEN: "token-abc",
    TELEGRAM_BOT_TOKEN: "bot-token"
  });
  const originalFetch = globalThis.fetch;
  const dispatches = [];

  try {
    installFetch({
      vehicles: [{ ...vehicle, telegram_chat_id: "123456" }],
      logs: [oilLog],
      onDispatch: (row) => dispatches.push(row)
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-29" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 1);
    assert.deepEqual(
      res.body.results[0].channels.map((item) => item.channel),
      ["whatsapp", "telegram"]
    );
    assert.deepEqual(
      dispatches.map((row) => row.channel),
      ["whatsapp", "telegram"]
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("cron reports a failed send when the WhatsApp provider is not configured", async () => {
  resetEnv({ ...SUPABASE_ENV, WHATSAPP_PROVIDER: "fonnte" });
  const originalFetch = globalThis.fetch;

  try {
    installFetch({ vehicles: [vehicle], logs: [oilLog] });

    const res = createMockRes();
    await handler({ method: "GET", query: { today: "2026-12-29" }, headers: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 0);
    assert.equal(res.body.results[0].action, "failed");
    assert.equal(res.body.results[0].sendStatus, "not_configured");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
