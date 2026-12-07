import {
  addYearsToIsoDate,
  diffCalendarDaysIso,
  extractIsoDate,
  getLocalTodayIso
} from "./date.js";

/**
 * Annual STNK tax and 5-yearly plate renewal reminders.
 *
 * @module utils/tax-reminders
 */

/**
 * @param {string | null | undefined} currentDueDate
 * @param {"tax" | "plate"} [kind="tax"]
 * @param {string} [referenceDateIso]
 * @returns {string}
 */
export function calculateNextTaxDueDate(currentDueDate, kind = "tax", referenceDateIso) {
  const stepYears = kind === "plate" ? 5 : 1;
  const refIso = extractIsoDate(referenceDateIso) || getLocalTodayIso();

  const validCurrent = extractIsoDate(currentDueDate);
  let nextDue = validCurrent
    ? addYearsToIsoDate(validCurrent, stepYears)
    : addYearsToIsoDate(refIso, stepYears);

  let guard = 0;
  while (nextDue <= refIso && guard < 10) {
    nextDue = addYearsToIsoDate(nextDue, stepYears);
    guard += 1;
  }

  return nextDue;
}

/**
 * @param {import("../types.js").Vehicle | null} vehicle
 * @param {string} [todayIso]
 * @param {import("../types.js").MaintenanceLog[]} [maintenanceLogs]
 * @returns {import("../types.js").TaxReminderItem[]}
 */
export function summarizeTaxReminders(vehicle, todayIso = getLocalTodayIso(), maintenanceLogs = []) {
  if (!vehicle) return [];
  const refToday = String(todayIso || getLocalTodayIso()).slice(0, 10);

  /** @type {import("../types.js").TaxReminderItem[]} */
  const items = [];

  const configs = [
    {
      kind: /** @type {const} */ ("tax"),
      label: "Pajak Tahunan (STNK)",
      rawDue: vehicle.tax_due_date,
      keywords: ["pajak tahunan", "pajak stnk", "stnk"]
    },
    {
      kind: /** @type {const} */ ("plate"),
      label: "Ganti Plat & STNK 5 Tahunan",
      rawDue: vehicle.plate_due_date,
      keywords: ["plat 5 tahunan", "ganti plat", "5 tahunan"]
    }
  ];

  for (const cfg of configs) {
    const rawDueStr = extractIsoDate(cfg.rawDue);
    if (!rawDueStr) continue;

    let effectiveDue = rawDueStr;
    let needsProfileSync = false;
    let paymentApplied = false;

    const matchingPayments = (maintenanceLogs || [])
      .filter((m) => {
        const titleLower = String(m.title || "").toLowerCase();
        if (
          cfg.kind === "tax" &&
          (titleLower.includes("5 tahunan") || titleLower.includes("ganti plat"))
        ) {
          return false;
        }
        return cfg.keywords.some((kw) => titleLower.includes(kw));
      })
      .sort((a, b) => String(b.logged_at || "").localeCompare(String(a.logged_at || "")));

    if (matchingPayments.length > 0) {
      const latestPaidDate = extractIsoDate(matchingPayments[0].logged_at);
      if (latestPaidDate) {
        const daysBeforeDue = diffCalendarDaysIso(latestPaidDate, effectiveDue);
        if (daysBeforeDue <= 90 && latestPaidDate >= addYearsToIsoDate(effectiveDue, -1)) {
          effectiveDue = calculateNextTaxDueDate(effectiveDue, cfg.kind, latestPaidDate);
          needsProfileSync = effectiveDue !== rawDueStr;
          paymentApplied = true;
        }
      }
    }

    const daysRemaining = diffCalendarDaysIso(refToday, effectiveDue);
    const overdue = daysRemaining < 0;
    const urgent = !overdue && daysRemaining <= 30;
    const paid = paymentApplied && !overdue;
    const canPay = overdue || daysRemaining <= 90;

    items.push({
      kind: cfg.kind,
      label: cfg.label,
      dueDate: effectiveDue,
      daysRemaining,
      overdue,
      urgent,
      paid,
      canPay,
      needsProfileSync
    });
  }

  return items;
}
