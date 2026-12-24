import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRuleGroupCards,
  computeHealthScore,
  renderHealthRing,
  renderOilReminderCard,
  renderReminderCard,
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

function buildRows(todayIso = "2026-12-06", runningOdo = 15000) {
  return summarizeRuleServiceReminders({
    rules,
    maintenanceLogs: [oilLog],
    vehicle,
    runningOdo,
    initialOdo: 10000,
    todayIso
  });
}

test("rule group cards group by badge and show interval plus thresholds", () => {
  const html = buildRuleGroupCards(rules, { ENGINE: "Mesin", CVT: "Transmisi" });

  assert.equal((html.match(/rounded-xl border border-slate-200 bg-white p-3\.5/g) || []).length, 2);
  assert.match(html, /ENGINE/);
  assert.match(html, /CVT/);
  assert.match(html, /Mesin/);
  assert.match(html, /Transmisi/);
  assert.match(html, /Oli Mesin \(Engine Oil\)/);
  assert.match(html, /Oli mesin harian/);
  assert.match(html, /Tiap 2\.500 km \/ 1 bln/);
  assert.match(html, /Tiap 24\.000 km \/ 24 bln/);
  assert.match(html, /Warn 75%/);
  assert.match(html, /Crit 90%/);
  assert.match(html, /Warn 80%/);
  assert.match(html, /Crit 95%/);
  assert.match(html, /1 komponen/);
});

test("rule group cards render an empty state when no rules match", () => {
  const html = buildRuleGroupCards([], {});
  assert.match(html, /Belum ada aturan komponen/);
  assert.match(html, /col-span-full/);
});

test("reminder cards show the log-derived schedule, wear bar and status pill", () => {
  const rows = buildRows();
  const oilRow = rows.find((row) => row.ruleId === "r-oil");
  assert.ok(oilRow);

  const html = renderReminderCard(oilRow);
  assert.match(html, /Oli Mesin \(Engine Oil\)/);
  assert.match(html, /Servis terakhir 01 Des 2026 • 12\.000 km/);
  assert.match(html, /Target 14\.500 km/);
  assert.match(html, /Target 01 Jan 2027/);
  assert.match(html, /Interval 2\.500 km/);
  assert.match(html, /Interval 1 bln/);
  assert.match(html, /Terlambat/);
  assert.match(html, /bg-rose-500/);
  assert.match(html, /style="width: \d+%"/);

  const cvtRow = rows.find((row) => row.ruleId === "r-cvt");
  assert.ok(cvtRow);
  const cvtHtml = renderReminderCard(cvtRow);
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
    peakWearPct: 0,
    severityRank: 0
  };

  assert.ok(
    resolveReminderBadge({ ...base, status: "overdue" }).badgeClass.startsWith(
      "bg-rose-100 text-rose-700"
    )
  );
  assert.ok(
    resolveReminderBadge({ ...base, status: "due-soon" }).badgeClass.startsWith(
      "bg-amber-100 text-amber-800"
    )
  );
  assert.ok(
    resolveReminderBadge({ ...base, status: "scheduled" }).badgeClass.startsWith(
      "bg-emerald-100 text-emerald-700"
    )
  );
  assert.ok(
    resolveReminderBadge({ ...base, status: "no-history" }).badgeClass.startsWith(
      "bg-slate-200/80 text-slate-700"
    )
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

test("computeHealthScore counts only safe components as healthy", () => {
  const rows = buildRows();
  assert.equal(rows.length, 2);
  assert.equal(computeHealthScore(rows), 50);
  assert.equal(computeHealthScore([]), 100);

  const allSafe = /** @type {import("../js/types.js").RuleServiceReminder[]} */ (
    rows.map((row) => ({ ...row, status: "scheduled" }))
  );
  assert.equal(computeHealthScore(allSafe), 100);
});

test("renderHealthRing clamps the score and draws a proportional arc", () => {
  const full = renderHealthRing(100);
  assert.match(full, /stroke-dasharray="213\.6 0\.0"/);
  assert.match(full, />100%</);

  const half = renderHealthRing(50);
  assert.match(half, />50%</);

  assert.match(renderHealthRing(-20), />0%</);
  assert.match(renderHealthRing(180), />100%</);
});

test("oil reminder card shows the H-3 schedule and a WhatsApp link", () => {
  const html = renderOilReminderCard(vehicle, [oilLog], "2026-12-29");

  assert.match(html, /Ganti Oli Mesin \(Bulanan\)/);
  assert.match(html, /Oli terakhir: 01 Des 2026/);
  assert.match(html, /Jatuh tempo:\s*01 Jan 2027/);
  assert.match(html, /Pengingat H-3: 29 Des 2026/);
  assert.match(html, /https:\/\/wa\.me\/6281234567890\?text=/);
  assert.match(html, /Kirim WhatsApp/);
});

test("oil reminder card renders a prompt without history and nothing without a vehicle", () => {
  const html = renderOilReminderCard(vehicle, [], "2026-12-29");
  assert.match(html, /Belum ada catatan ganti oli/);
  assert.doesNotMatch(html, /wa\.me/);

  assert.equal(renderOilReminderCard(null, [oilLog], "2026-12-29"), "");
});
