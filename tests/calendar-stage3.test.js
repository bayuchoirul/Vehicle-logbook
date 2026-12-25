import test from "node:test";
import assert from "node:assert/strict";
import { collectCalendarEntries } from "../js/components/calendar/model.js";
import { renderLogCalendar } from "../js/components/calendar/render.js";

const TODAY = "2026-12-25";

const fuelLog = /** @type {any} */ ({
  id: "f1",
  logged_at: "2026-12-04",
  fuel_brand: "Pertamax",
  liters: 3.7,
  total_cost: 50000,
  odometer_km: 53914
});

const serviceLog = /** @type {any} */ ({
  id: "m1",
  logged_at: "2026-12-10",
  title: "Ganti oli mesin",
  category: "oil",
  total_cost: 65000
});

const paymentLog = /** @type {any} */ ({
  id: "m2",
  logged_at: "2026-12-12",
  title: "Perpanjang STNK",
  category: "tax",
  total_cost: 25000
});

const trip = /** @type {any} */ ({
  id: "t1",
  started_at: "2026-12-04",
  origin: "SPBU Krukut",
  destination: "Rumah Andara",
  distance_km: 94
});

const overdueReminder = /** @type {any} */ ({
  id: "r1",
  date: "2026-12-01",
  title: "Servis oli jatuh tempo",
  label: "Terlambat",
  action: "maint"
});

const soonReminder = /** @type {any} */ ({
  id: "r2",
  date: "2026-12-28",
  title: "STNK jatuh tempo",
  label: "5 hari lagi",
  action: "tax"
});

function entriesFor(overrides = {}) {
  return collectCalendarEntries({
    fuelLogs: [fuelLog],
    maintenanceLogs: [serviceLog, paymentLog],
    trips: [trip],
    reminders: [overdueReminder, soonReminder],
    todayIso: TODAY,
    ...overrides
  });
}

function render(overrides = {}) {
  return renderLogCalendar({
    monthKey: "2026-12",
    todayIso: TODAY,
    entries: entriesFor(),
    renderEntryRow: (entry) => `<div data-row="${entry.id}"></div>`,
    renderReminderRow: (entry) => `<div data-reminder="${entry.id}"></div>`,
    ...overrides
  });
}

test("the calendar carries all four marker kinds plus due reminders", () => {
  const kinds = new Set(entriesFor().map((entry) => entry.kind));
  for (const kind of /** @type {const} */ (["fuel", "service", "payment", "trip", "reminder"])) {
    assert.ok(kinds.has(kind), `missing ${kind}`);
  }
});

test("reminder tone marks an overdue due date differently from an approaching one", () => {
  const byId = new Map(entriesFor().map((entry) => [entry.id, entry]));
  assert.equal(byId.get("r1").tone, "rose", "a past due date must read as overdue");
  assert.equal(byId.get("r2").tone, "amber", "a future due date must read as approaching");
});

test("mobile cells render colour dots while desktop cells render badges", () => {
  const html = render();
  assert.match(html, /md:hidden/, "mobile dot container is missing");
  assert.match(html, /hidden[^"]*md:block|md:flex/, "desktop badge container is missing");
});

test("without a selected date the panel lists the whole month", () => {
  const html = render();
  assert.match(html, /Semua log Desember 2026/);
  assert.doesNotMatch(html, /data-cal-show-all/, "clear-filter must not show without a filter");
  for (const id of ["fuel-f1", "maint-m1", "maint-m2", "trip-t1"]) {
    assert.match(html, new RegExp(`data-row="${id}"`), `month panel is missing ${id}`);
  }
});

test("selecting a date filters the panel and offers a clear-filter control", () => {
  const html = render({ selectedDate: "2026-12-04" });
  assert.match(html, /Log 04 Des 2026/);
  assert.match(html, /data-cal-show-all/);
  assert.match(html, /Tampilkan Semua Bulan/);
  assert.match(html, /data-row="fuel-f1"/);
  assert.match(html, /data-row="trip-t1"/);
  assert.doesNotMatch(html, /data-row="maint-m1"/, "other dates must be filtered out");
});

test("an empty selected date still offers adding a log on that date", () => {
  const html = render({ selectedDate: "2026-12-31" });
  assert.match(html, /Belum ada catatan pada tanggal ini/);
  assert.match(html, /data-add-log-date="2026-12-31"/);
});

test("reminders can be hidden without dropping the historical markers", () => {
  const html = renderLogCalendar({
    monthKey: "2026-12",
    todayIso: TODAY,
    entries: entriesFor({ showReminders: false }),
    renderEntryRow: (entry) => `<div data-row="${entry.id}"></div>`,
    renderReminderRow: (entry) => `<div data-reminder="${entry.id}"></div>`
  });
  assert.doesNotMatch(html, /data-reminder="r1"/);
  assert.match(html, /data-row="fuel-f1"/);
});
