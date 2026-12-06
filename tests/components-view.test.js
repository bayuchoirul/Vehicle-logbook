import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRulesTableRows,
  renderOilReminderRow,
  renderReminderRow,
  resolveReminderBadge
} from "../js/controllers/components/rules-view.js";
import { summarizeRuleServiceReminders } from "../js/utils/service-reminders.js";

const vehicle = {
  id: "v1",
  name: "Vario 110",
  plate_number: "B 1234 XYZ",
  vehicle_type: "matic",
  initial_odometer_km: 10000,
  whatsapp_number: "081234567890",
  created_at: "2026-01-01"
};

const rules = [
  {
    id: "r-oil",
    vehicle_type: "all",
    badge_label: "ENGINE",
    category_name: "Oli Mesin (Engine Oil)",
    description: "Oli mesin harian",
    default_max_km: 2500,
    default_max_months: 1,
    warn_threshold_pct: 75,
    crit_threshold_pct: 90
  },
  {
    id: "r-cvt",
    vehicle_type: "matic",
    badge_label: "CVT",
    category_name: "V-Belt CVT",
    description: "Sabuk CVT",
    default_max_km: 24000,
    default_max_months: 24,
    warn_threshold_pct: 80,
    crit_threshold_pct: 95
  }
];

const oilLog = {
  id: "m1",
  vehicle_id: "v1",
  logged_at: "2026-12-01",
  odometer_km: 12000,
  category: "oil_change",
  title: "Ganti Oli Mesin",
  total_cost: 60000
};

test("rules table rows render interval, thresholds and type badges", () => {
  const html = buildRulesTableRows(rules);

  assert.match(html, /Oli Mesin \(Engine Oil\)/);
  assert.match(html, /Oli mesin harian/);
  assert.match(html, /2\.500 km/);
  assert.match(html, /1 bln/);
  assert.match(html, /75%/);
  assert.match(html, /90%/);
  assert.match(html, /V-Belt CVT/);
  assert.match(html, /24\.000 km/);
  assert.match(html, /80%/);
  assert.match(html, /95%/);
  assert.match(html, /MATIC/);
  assert.match(html, /UMUM/);
  assert.equal((html.match(/<tr class="align-top">/g) || []).length, 2);
});

test("rules table renders an empty state when no rules match", () => {
  const html = buildRulesTableRows([]);
  assert.match(html, /Belum ada aturan komponen/);
  assert.match(html, /colspan="7"/);
});

test("reminder rows show the log-derived schedule and status badge", () => {
  const rows = summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: [oilLog],
    vehicle,
    runningOdo: 15000,
    initialOdo: 10000,
    todayIso: "2026-12-06"
  });

  const oilRow = rows.find((row) => row.ruleId === "r-oil");
  assert.ok(oilRow);

  const html = renderReminderRow(oilRow);
  assert.match(html, /Oli Mesin \(Engine Oil\)/);
  assert.match(html, /Servis terakhir 01 Des 2026 • 12\.000 km/);
  assert.match(html, /Target 14\.500 km/);
  assert.match(html, /Target 01 Jan 2027/);
  assert.match(html, /Terlambat/);
  assert.match(html, /bg-rose-100 text-rose-700/);

  const cvtRow = rows.find((row) => row.ruleId === "r-cvt");
  assert.ok(cvtRow);
  const cvtHtml = renderReminderRow(cvtRow);
  assert.match(cvtHtml, /Belum ada catatan servis untuk komponen ini/);
  assert.match(cvtHtml, /Belum ada riwayat/);
});

test("resolveReminderBadge maps each status to its palette and label", () => {
  const base = {
    ruleId: "r",
    categoryName: "X",
    badgeLabel: "ENGINE",
    vehicleType: "all",
    description: "",
    maxKm: 0,
    maxMonths: 0,
    hasServiceHistory: true,
    lastServiceDate: "2026-12-01",
    lastServiceOdo: 12000,
    nextDueKm: null,
    remainingKm: null,
    nextDueDate: "",
    remainingDays: null,
    severityRank: 0
  };

  assert.equal(resolveReminderBadge({ ...base, status: "overdue" }).badgeClass, "bg-rose-100 text-rose-700");
  assert.equal(
    resolveReminderBadge({ ...base, status: "due-soon" }).badgeClass,
    "bg-amber-100 text-amber-800"
  );
  assert.equal(
    resolveReminderBadge({ ...base, status: "scheduled" }).badgeClass,
    "bg-emerald-100 text-emerald-700"
  );
  assert.equal(
    resolveReminderBadge({ ...base, status: "no-history" }).badgeClass,
    "bg-slate-200/80 text-slate-700"
  );

  const overdue = resolveReminderBadge({
    ...base,
    status: "overdue",
    remainingKm: -500,
    remainingDays: -4
  });
  assert.match(overdue.statusText, /lewat 500 km/);
  assert.match(overdue.statusText, /lewat 4 hari/);
});

test("oil reminder row shows the H-3 schedule and a WhatsApp link", () => {
  const html = renderOilReminderRow(vehicle, [oilLog], "2026-12-29");

  assert.match(html, /Ganti Oli Mesin \(Bulanan\)/);
  assert.match(html, /Oli terakhir: 01 Des 2026/);
  assert.match(html, /Jatuh tempo:\s*01 Jan 2027/);
  assert.match(html, /Pengingat H-3: 29 Des 2026/);
  assert.match(html, /H-3/);
  assert.match(html, /https:\/\/wa\.me\/6281234567890\?text=/);
  assert.match(html, /Kirim WhatsApp/);
});

test("oil reminder row renders a prompt when there is no oil history", () => {
  const html = renderOilReminderRow(vehicle, [], "2026-12-29");
  assert.match(html, /Belum ada catatan ganti oli/);
  assert.doesNotMatch(html, /wa\.me/);
});

test("oil reminder row is empty without an active vehicle", () => {
  assert.equal(renderOilReminderRow(null, [oilLog], "2026-12-29"), "");
});
