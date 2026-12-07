import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOilReminderMessage,
  buildOilReminderWhatsAppUrl,
  findLatestOilChangeLog,
  isOilChangeLog,
  normalizeWhatsAppNumber,
  resolveOilChangeReminder,
  resolveOilRuleId,
  shouldSendOilReminder
} from "../js/utils/oil-reminder.js";

function oilLog(loggedAt, odometerKm = 1000, extra = {}) {
  return {
    id: `m-${loggedAt}`,
    vehicle_id: "v1",
    logged_at: loggedAt,
    odometer_km: odometerKm,
    category: "oil_change",
    title: "Ganti Oli Mesin",
    total_cost: 60000,
    ...extra
  };
}

test("December 1 oil change schedules January 1 due date and December 29 H-3 reminder", () => {
  const reminder = resolveOilChangeReminder({
    vehicle: { id: "v1", name: "Vario 110" },
    maintenanceLogs: [oilLog("2026-12-01", 12000)],
    todayIso: "2026-12-06"
  });

  assert.equal(reminder.hasHistory, true);
  assert.equal(reminder.lastChangeDate, "2026-12-01");
  assert.equal(reminder.dueDate, "2027-01-01");
  assert.equal(reminder.reminderDate, "2026-12-29");
  assert.equal(reminder.daysUntilDue, 26);
  assert.equal(reminder.daysUntilReminder, 23);
  assert.equal(reminder.status, "scheduled");
  assert.equal(reminder.shouldNotify, false);
});

test("H-3 window, due today and overdue statuses are resolved from the same schedule", () => {
  const logs = [oilLog("2026-12-01", 12000)];

  const beforeWindow = resolveOilChangeReminder({ maintenanceLogs: logs, todayIso: "2026-12-28" });
  assert.equal(beforeWindow.status, "scheduled");
  assert.equal(beforeWindow.shouldNotify, false);

  const h3 = resolveOilChangeReminder({ maintenanceLogs: logs, todayIso: "2026-12-29" });
  assert.equal(h3.status, "due-soon");
  assert.equal(h3.daysUntilDue, 3);
  assert.equal(h3.shouldNotify, true);

  const dueToday = resolveOilChangeReminder({ maintenanceLogs: logs, todayIso: "2027-01-01" });
  assert.equal(dueToday.status, "due-today");
  assert.equal(dueToday.shouldNotify, true);

  const overdue = resolveOilChangeReminder({ maintenanceLogs: logs, todayIso: "2027-01-04" });
  assert.equal(overdue.status, "overdue");
  assert.equal(overdue.daysUntilDue, -3);
  assert.equal(overdue.shouldNotify, true);
});

test("month-end oil changes clamp to the last day of the next month", () => {
  const reminder = resolveOilChangeReminder({
    maintenanceLogs: [oilLog("2027-01-31", 15000)],
    todayIso: "2027-02-01"
  });

  assert.equal(reminder.dueDate, "2027-02-28");
  assert.equal(reminder.reminderDate, "2027-02-25");
});

test("the newest oil change log resets the monthly schedule", () => {
  const logs = [
    oilLog("2026-11-01", 9000),
    oilLog("2026-12-01", 12000),
    oilLog("2026-11-20", 11000)
  ];

  const latest = findLatestOilChangeLog(logs);
  assert.equal(latest?.logged_at, "2026-12-01");

  const reminder = resolveOilChangeReminder({ maintenanceLogs: logs, todayIso: "2026-12-02" });
  assert.equal(reminder.lastChangeDate, "2026-12-01");
  assert.equal(reminder.dueDate, "2027-01-01");
});

test("title-based oil logs are detected even without the oil_change category", () => {
  const reminder = resolveOilChangeReminder({
    maintenanceLogs: [
      oilLog("2026-12-01", 12000, { category: "other", title: "Ganti Oli Mesin & Gardan" })
    ],
    todayIso: "2026-12-29"
  });

  assert.equal(reminder.hasHistory, true);
  assert.equal(reminder.status, "due-soon");
});

test("gear oil changes never reset the engine oil schedule", () => {
  assert.equal(
    isOilChangeLog(/** @type {any} */ ({ category: "oil_change", title: "Ganti Oli Gardan" })),
    false
  );
  assert.equal(
    isOilChangeLog(/** @type {any} */ ({ category: "other", title: "Oli Transmisi" })),
    false
  );
  assert.equal(
    isOilChangeLog(/** @type {any} */ ({ category: "oil_change", title: "Ganti Oli Mesin" })),
    true
  );

  const reminder = resolveOilChangeReminder({
    maintenanceLogs: [
      oilLog("2026-11-01", 10000),
      oilLog("2026-12-20", 12500, { category: "oil_change", title: "Ganti Oli Gardan" })
    ],
    todayIso: "2026-12-21"
  });

  assert.equal(reminder.lastChangeDate, "2026-11-01");
  assert.equal(reminder.dueDate, "2026-12-01");
  assert.equal(reminder.status, "overdue");
});

test("stages escalate from H-3 to H-1 to due day to overdue", () => {
  const logs = [oilLog("2026-12-01", 12000)];

  const stageAt = (todayIso) =>
    resolveOilChangeReminder({ maintenanceLogs: logs, todayIso }).stage;

  assert.equal(stageAt("2026-12-28"), null);
  assert.equal(stageAt("2026-12-29"), "h3");
  assert.equal(stageAt("2026-12-30"), "h3");
  assert.equal(stageAt("2026-12-31"), "h1");
  assert.equal(stageAt("2027-01-01"), "due");
  assert.equal(stageAt("2027-01-02"), "overdue");
});

test("shouldSendOilReminder dedupes per stage and repeats overdue after the window", () => {
  assert.equal(shouldSendOilReminder({ stage: null, daysUntilDue: 10 }), false);
  assert.equal(
    shouldSendOilReminder({ stage: "h3", daysUntilDue: 3, lastSentStage: "h3" }),
    false
  );
  assert.equal(
    shouldSendOilReminder({ stage: "h1", daysUntilDue: 1, lastSentStage: "h3" }),
    true
  );
  assert.equal(
    shouldSendOilReminder({ stage: "due", daysUntilDue: 0, lastSentStage: "h1" }),
    true
  );

  assert.equal(
    shouldSendOilReminder({
      stage: "overdue",
      daysUntilDue: -1,
      lastSentStage: "overdue",
      lastSentAtIso: "2027-01-03T01:00:00+00:00",
      todayIso: "2027-01-04",
      repeatDays: 3
    }),
    false
  );
  assert.equal(
    shouldSendOilReminder({
      stage: "overdue",
      daysUntilDue: -5,
      lastSentStage: "overdue",
      lastSentAtIso: "2027-01-03T01:00:00+00:00",
      todayIso: "2027-01-06",
      repeatDays: 3
    }),
    true
  );
});

test("progress tracks elapsed days across the interval", () => {
  const logs = [oilLog("2026-12-01", 12000)];

  const mid = resolveOilChangeReminder({ maintenanceLogs: logs, todayIso: "2026-12-16" });
  assert.equal(mid.intervalDays, 31);
  assert.equal(mid.elapsedDays, 15);
  assert.equal(mid.progressPct, 48);

  const overdue = resolveOilChangeReminder({ maintenanceLogs: logs, todayIso: "2027-01-10" });
  assert.equal(overdue.progressPct, 100);
});

test("resolveOilRuleId finds the engine oil component rule", () => {
  assert.equal(
    resolveOilRuleId(
      /** @type {any} */ ([
        { id: "r1", category_name: "V-Belt CVT" },
        { id: "r2", category_name: "Oli Mesin (Engine Oil)" }
      ])
    ),
    "r2"
  );
  assert.equal(
    resolveOilRuleId(/** @type {any} */ ([{ id: "r1", category_name: "Busi" }])),
    ""
  );
  assert.equal(resolveOilRuleId([]), "");
});

test("missing oil history returns a no-history reminder", () => {
  const reminder = resolveOilChangeReminder({
    maintenanceLogs: [oilLog("2026-12-01", 12000, { category: "tires", title: "Ganti Ban" })],
    todayIso: "2026-12-29"
  });

  assert.equal(reminder.hasHistory, false);
  assert.equal(reminder.status, "no-history");
  assert.equal(reminder.shouldNotify, false);
});

test("reminder message includes schedule, H-3 status and vehicle identity", () => {
  const reminder = resolveOilChangeReminder({
    maintenanceLogs: [oilLog("2026-12-01", 12000)],
    todayIso: "2026-12-29"
  });

  const message = buildOilReminderMessage({
    vehicle: { id: "v1", name: "Vario 110", plate_number: "B 1234 XYZ" },
    reminder
  });

  assert.match(message, /Pengingat Ganti Oli Mesin/);
  assert.match(message, /Vario 110 \(B 1234 XYZ\)/);
  assert.match(message, /Oli terakhir diganti: 01 Des 2026/);
  assert.match(message, /Jadwal ganti berikutnya: 01 Jan 2027/);
  assert.match(message, /Status: H-3/);
  assert.match(message, /Odometer saat ganti terakhir: 12\.000 km/);
});

test("reminder message adapts its headline to the escalation stage", () => {
  const logs = [oilLog("2026-12-01", 12000)];
  const vehicle = { id: "v1", name: "Vario 110", plate_number: "B 1234 XYZ" };

  const at = (todayIso) =>
    buildOilReminderMessage({
      vehicle,
      reminder: resolveOilChangeReminder({ maintenanceLogs: logs, todayIso })
    });

  assert.match(at("2026-12-31"), /Status: jatuh tempo BESOK/);
  assert.match(at("2027-01-01"), /Jadwal Ganti Oli Mesin HARI INI/);
  assert.match(at("2027-01-01"), /Status: jatuh tempo HARI INI/);
  assert.match(at("2027-01-04"), /Oli Mesin TERLAMBAT Diganti/);
  assert.match(at("2027-01-04"), /Status: TERLAMBAT 3 hari/);
  assert.match(at("2027-01-04"), /Segera ganti oli mesin/);
});

test("scheduled oil reminder does not push an urgent action", () => {
  const reminder = resolveOilChangeReminder({
    maintenanceLogs: [oilLog("2026-12-01", 12000)],
    todayIso: "2026-12-06"
  });

  const message = buildOilReminderMessage({
    vehicle: { id: "v1", name: "Vario 110" },
    reminder
  });

  assert.match(message, /masih 26 hari lagi/);
  assert.match(message, /Tidak ada tindakan mendesak/);
  assert.doesNotMatch(message, /Segera jadwalkan/);
});

test("WhatsApp numbers are normalized and wa.me links are built", () => {
  assert.equal(normalizeWhatsAppNumber("0812-3456-7890"), "6281234567890");
  assert.equal(normalizeWhatsAppNumber("+62 812 3456 7890"), "6281234567890");
  assert.equal(normalizeWhatsAppNumber("81234567890"), "6281234567890");
  assert.equal(normalizeWhatsAppNumber(""), "");

  assert.equal(
    buildOilReminderWhatsAppUrl("081234567890", "Halo dunia"),
    "https://wa.me/6281234567890?text=Halo%20dunia"
  );
  assert.equal(
    buildOilReminderWhatsAppUrl("", "Halo dunia"),
    "https://wa.me/?text=Halo%20dunia"
  );
});
