import test from "node:test";
import assert from "node:assert/strict";

globalThis.document = /** @type {any} */ ({
  querySelector: () => null,
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {},
    setAttribute() {},
    addEventListener() {}
  }),
  body: { appendChild() {} }
});

const {
  buildMonthGrid,
  collectCalendarEntries,
  renderLogCalendar,
  renderReminderRow,
  shiftMonthKey
} = await import("../js/components/log-calendar.js");

const TODAY = "2026-12-09";

const fuelLogs = [
  {
    id: "f1",
    vehicle_id: "v1",
    logged_at: "2026-12-03",
    odometer_km: 13060,
    liters: 3.1,
    total_cost: 46500,
    fuel_brand: "Pertalite",
    station_name: "Pertamina Cinere",
    is_full_tank: true
  }
];

const maintenanceLogs = [
  {
    id: "m1",
    vehicle_id: "v1",
    logged_at: "2026-12-05",
    odometer_km: 13100,
    category: "oil_change",
    title: "Ganti Oli Mesin",
    workshop_name: "AHASS",
    total_cost: 85000,
    next_due_km: 15600
  },
  {
    id: "m2",
    vehicle_id: "v1",
    logged_at: "2026-12-06",
    odometer_km: 13120,
    category: "other",
    title: "Bayar Pajak STNK Tahunan",
    workshop_name: "Samsat",
    total_cost: 250000,
    next_due_km: null
  }
];

test("buildMonthGrid starts on Monday and marks today", () => {
  const grid = buildMonthGrid("2026-12", TODAY);

  assert.equal(grid.label, "Desember 2026");
  assert.deepEqual(grid.weekdayLabels, ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]);
  assert.equal(grid.weeks[0][0].iso, "2026-11-30");
  assert.equal(grid.weeks[0][0].inMonth, false);
  assert.equal(grid.weeks[0][1].iso, "2026-12-01");
  assert.equal(grid.weeks[0][1].inMonth, true);

  const todayCell = grid.weeks.flat().find((cell) => cell.iso === TODAY);
  assert.ok(todayCell);
  assert.equal(todayCell.isToday, true);
  assert.equal(grid.weeks.every((week) => week.length === 7), true);
});

test("shiftMonthKey crosses year boundaries", () => {
  assert.equal(shiftMonthKey("2026-12", 1), "2027-01");
  assert.equal(shiftMonthKey("2026-01", -1), "2025-12");
  assert.equal(shiftMonthKey("2026-06", 0), "2026-06");
});

test("collectCalendarEntries classifies fuel, service and payment logs", () => {
  const entries = collectCalendarEntries({
    fuelLogs,
    maintenanceLogs,
    todayIso: TODAY
  });

  const kinds = entries.map((entry) => `${entry.kind}:${entry.date}`);
  assert.deepEqual(kinds, [
    "fuel:2026-12-03",
    "service:2026-12-05",
    "payment:2026-12-06"
  ]);
  assert.equal(entries[0].cost, 46500);
  assert.equal(entries[0].log.id, "f1");
});

test("collectCalendarEntries fills shared defaults for every kind", () => {
  const entries = collectCalendarEntries({ fuelLogs, maintenanceLogs, todayIso: TODAY });
  const fuel = entries.find((entry) => entry.id === "fuel-f1");
  const service = entries.find((entry) => entry.id === "maint-m1");

  for (const entry of [fuel, service]) {
    assert.equal(entry.reminder, false);
    assert.equal(entry.tone, "amber");
    assert.equal(entry.action, "");
    assert.equal(entry.actionRuleId, "");
    assert.equal(entry.whatsappUrl, "");
  }
  assert.equal(fuel.label, "3,10 L");
});

test("collectCalendarEntries respects category, search and reminder toggle", () => {
  const fuelOnly = collectCalendarEntries({
    fuelLogs,
    maintenanceLogs,
    category: "fuel",
    todayIso: TODAY
  });
  assert.equal(fuelOnly.length, 1);
  assert.equal(fuelOnly[0].kind, "fuel");

  const searched = collectCalendarEntries({
    fuelLogs,
    maintenanceLogs,
    searchQuery: "samsat",
    todayIso: TODAY
  });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].kind, "payment");

  const reminders = [
    {
      id: "reminder-oil",
      date: "2026-12-01",
      title: "Ganti Oli Mesin",
      label: "Jatuh tempo",
      action: /** @type {const} */ ("oil")
    }
  ];

  const hidden = collectCalendarEntries({
    fuelLogs,
    maintenanceLogs,
    reminders,
    showReminders: false,
    todayIso: TODAY
  });
  assert.equal(hidden.some((entry) => entry.reminder), false);

  const shown = collectCalendarEntries({
    fuelLogs,
    maintenanceLogs,
    reminders,
    showReminders: true,
    todayIso: TODAY
  });
  const reminder = shown.find((entry) => entry.reminder);
  assert.ok(reminder);
  assert.equal(reminder.tone, "rose");
});

test("renderLogCalendar caps desktop badges and shows the overflow counter", () => {
  const entries = collectCalendarEntries({ fuelLogs, maintenanceLogs, todayIso: TODAY });
  const html = renderLogCalendar({
    monthKey: "2026-12",
    todayIso: TODAY,
    entries,
    renderEntryRow: (entry) => `<div data-row="${entry.id}"></div>`,
    renderReminderRow: () => ""
  });

  assert.match(html, /Desember 2026/);
  assert.match(html, /Rp 381\.500/);
  assert.match(html, /3 transaksi/);
  assert.match(html, /data-cal-date="2026-12-03"/);
  assert.match(html, /data-cal-nav="-1"/);
  assert.match(html, /Tampilkan Pengingat Jatuh Tempo/);
  assert.doesNotMatch(html, /Tampilkan Semua Bulan/);
});

test("renderLogCalendar filters the panel by selected date and offers add-log", () => {
  const entries = collectCalendarEntries({ fuelLogs, maintenanceLogs, todayIso: TODAY });

  const selected = renderLogCalendar({
    monthKey: "2026-12",
    todayIso: TODAY,
    selectedDate: "2026-12-03",
    entries,
    renderEntryRow: (entry) => `<div data-row="${entry.id}"></div>`,
    renderReminderRow: () => ""
  });
  assert.match(selected, /Tampilkan Semua Bulan/);
  assert.match(selected, /Log 03 Des 2026/);
  assert.match(selected, /data-row="fuel-f1"/);
  assert.doesNotMatch(selected, /data-row="maint-m1"/);

  const empty = renderLogCalendar({
    monthKey: "2026-12",
    todayIso: TODAY,
    selectedDate: "2026-12-20",
    entries,
    renderEntryRow: () => "",
    renderReminderRow: () => ""
  });
  assert.match(empty, /Belum ada catatan pada tanggal ini/);
  assert.match(empty, /data-add-log-date="2026-12-20"/);
  assert.match(empty, /\+ Tambah Log di Tanggal Ini/);
});

test("renderReminderRow exposes dashed badges and quick actions", () => {
  const oilRow = renderReminderRow(
    {
      id: "reminder-oil",
      date: "2026-12-01",
      kind: "reminder",
      title: "Ganti Oli Mesin",
      label: "Jatuh tempo",
      cost: 0,
      reminder: true,
      tone: "rose",
      action: "oil",
      actionRuleId: "rule-oil",
      whatsappUrl: "https://wa.me/6281234567890?text=halo"
    },
    TODAY
  );
  assert.match(oilRow, /border-dashed/);
  assert.match(oilRow, /Terlambat 8 hari/);
  assert.match(oilRow, /Sudah Ganti Oli/);
  assert.match(oilRow, /add=maint&amp;rule=rule-oil|add=maint&rule=rule-oil/);
  assert.match(oilRow, /Kirim WhatsApp/);

  const taxRow = renderReminderRow(
    {
      id: "reminder-tax",
      date: "2026-12-20",
      kind: "reminder",
      title: "Pajak Tahunan (STNK)",
      label: "Jatuh tempo",
      cost: 0,
      reminder: true,
      tone: "amber",
      action: "tax",
      actionRuleId: "",
      whatsappUrl: ""
    },
    TODAY
  );
  assert.match(taxRow, /Sudah Bayar/);
  assert.match(taxRow, /pay=tax/);
  assert.match(taxRow, /11 hari lagi/);
});
