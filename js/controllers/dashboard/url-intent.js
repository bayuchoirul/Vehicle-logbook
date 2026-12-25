/**
 * Deep-link intent handler for dashboard URL parameters opened from the log
 * calendar (`?add=fuel|maint&date=YYYY-MM-DD&rule=<id>` or `?pay=tax|plate`).
 *
 * @module controllers/dashboard/url-intent
 */

/**
 * @param {{
 *   openFuelModal: (opts?: { date?: string }) => void,
 *   openMaintModalWithRule: (ruleId?: string, opts?: { date?: string }) => void,
 *   openPayTaxModal: (kind: "tax" | "plate") => void
 * } | null} dialogs
 */
export function applyUrlIntent(dialogs) {
  const params = new URLSearchParams(window.location.search);
  const add = params.get("add");
  const pay = params.get("pay");
  if (!add && !pay) return;

  const date = params.get("date") || "";
  const rule = params.get("rule") || "";
  window.history.replaceState(null, "", window.location.pathname);

  if (!dialogs) return;

  if (add === "fuel") {
    dialogs.openFuelModal({ date });
    return;
  }

  if (add === "maint") {
    dialogs.openMaintModalWithRule(rule || undefined, { date });
    return;
  }

  if (pay === "tax" || pay === "plate") {
    dialogs.openPayTaxModal(pay);
  }
}
