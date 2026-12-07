import test from "node:test";
import assert from "node:assert/strict";
import {
  addMonthsToIsoDate,
  addYearsToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  formatDateID,
  formatDurationDaysID
} from "../js/utils/date.js";
import { parseNumericInput, summarizeTaxReminders } from "../js/utils/metrics.js";

test("extractIsoDate and addMonthsToIsoDate clamp month-end dates safely", () => {
  assert.equal(extractIsoDate("2026-11-29T10:00:00Z"), "2026-11-29");
  assert.equal(extractIsoDate("invalid"), null);

  assert.equal(addMonthsToIsoDate("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsToIsoDate("2024-02-29", 12), "2025-02-28");
  assert.equal(addYearsToIsoDate("2026-03-04", 5), "2031-03-04");
});

test("diffCalendarDaysIso, formatDateID, and formatDurationDaysID format accurately", () => {
  assert.equal(diffCalendarDaysIso("2026-11-01", "2026-11-29"), 28);
  assert.equal(diffCalendarDaysIso("2026-11-29", "2026-11-20"), -9);

  assert.equal(formatDateID("2026-05-01"), "01 Mei 2026");
  assert.equal(formatDateID(null), "—");

  assert.equal(formatDurationDaysID(0), "0 hari");
  assert.equal(formatDurationDaysID(18), "18 hari");
  assert.equal(formatDurationDaysID(60), "2 bln");
  assert.equal(formatDurationDaysID(72), "2 bln 12 hr");
});

test("parseNumericInput handles comma decimals and empty inputs", () => {
  assert.equal(parseNumericInput("12,5"), 12.5);
  assert.equal(parseNumericInput(" 53000 "), 53000);
  assert.equal(parseNumericInput("", 3.7), 3.7);
  assert.equal(parseNumericInput("abc", 0), 0);
});

test("summarizeTaxReminders reconciles paid tax from maintenance logs", () => {
  const vehicle = {
    id: "v1",
    name: "Vario 110",
    tax_due_date: "2026-12-10",
    plate_due_date: "2028-12-10"
  };

  const maintenanceLogs = [
    {
      id: "m-tax",
      vehicle_id: "v1",
      logged_at: "2026-11-25",
      odometer_km: 53000,
      category: "other",
      title: "Pembayaran Pajak Tahunan (STNK)",
      total_cost: 210000
    }
  ];

  const items = summarizeTaxReminders(vehicle, "2026-11-29", maintenanceLogs);
  assert.equal(items.length, 2);

  const taxItem = items.find((i) => i.kind === "tax");
  assert.ok(taxItem);
  assert.equal(taxItem.dueDate, "2027-12-10");
  assert.equal(taxItem.needsProfileSync, true);
  assert.equal(taxItem.paid, true);

  const plateItem = items.find((i) => i.kind === "plate");
  assert.ok(plateItem);
  assert.equal(plateItem.paid, false);
});
