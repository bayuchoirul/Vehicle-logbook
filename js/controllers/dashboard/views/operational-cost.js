import { escapeHtml, qs } from "../../../utils/dom.js";
import { formatIDR, formatNumber } from "../../../utils/metrics.js";

/**
 * Operational cost breakdown card (fuel Rp/km vs service Rp/km vs total Rp/km).
 *
 * @module controllers/dashboard/views/operational-cost
 */

/**
 * @param {import("../../../types.js").VehicleTelemetrySummary} telemetry
 */
export function renderOperationalCostBreakdown(telemetry) {
  const container = qs("#operational-cost-breakdown");
  if (!container) return;

  const rhythmBadge = qs("#operational-cost-rhythm-badge");
  if (rhythmBadge) {
    /** @type {string[]} */
    const badges = [];
    if (telemetry.avgKmPerMonth !== null) {
      badges.push(`~${formatNumber(telemetry.avgKmPerMonth, 0)} km/bln`);
    }
    if (telemetry.avgKmPerFill !== null) {
      badges.push(`~${formatNumber(telemetry.avgKmPerFill, 0)} km/isi`);
    }
    rhythmBadge.textContent = badges.length ? badges.join(" • ") : "Menunggu data jarak";
  }

  const hasSpend = telemetry.totalSpend > 0;
  const fuelPctRounded = Math.round(telemetry.fuelSharePct);
  const maintPctRounded = hasSpend ? Math.max(0, 100 - fuelPctRounded) : 0;

  const fuelPerKmDisplay =
    telemetry.fuelCostPerKm !== null ? `${formatIDR(telemetry.fuelCostPerKm)} / km` : "—";
  const maintPerKmDisplay =
    telemetry.maintCostPerKm !== null ? `${formatIDR(telemetry.maintCostPerKm)} / km` : "—";
  const totalPerKmDisplay =
    telemetry.totalCostPerKm !== null ? `${formatIDR(telemetry.totalCostPerKm)} / km` : "—";

  const barHtml = hasSpend
    ? `
      <div class="space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span class="text-sky-700 tabular-nums">BBM ${fuelPctRounded}% (${escapeHtml(
            formatIDR(telemetry.totalFuelCost)
          )})</span>
          <span class="text-amber-700 tabular-nums">Servis ${maintPctRounded}% (${escapeHtml(
            formatIDR(telemetry.totalMaintenanceCost)
          )})</span>
        </div>
        <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div class="bg-sky-500 transition-all" style="width: ${fuelPctRounded}%" title="Proporsi BBM: ${fuelPctRounded}%"></div>
          <div class="bg-amber-500 transition-all" style="width: ${maintPctRounded}%" title="Proporsi Servis: ${maintPctRounded}%"></div>
        </div>
      </div>
    `
    : `<p class="text-xs text-slate-500 dark:text-slate-400">Belum ada pengeluaran BBM atau servis yang tercatat.</p>`;

  const metricCards = [
    {
      label: "BBM per km",
      value: fuelPerKmDisplay,
      valueCls: "text-sky-700",
      sub: `${fuelPctRounded}% dari total biaya`
    },
    {
      label: "Servis per km",
      value: maintPerKmDisplay,
      valueCls: "text-amber-700",
      sub: `${maintPctRounded}% dari total biaya`
    },
    {
      label: "Total Biaya Jalan",
      value: totalPerKmDisplay,
      valueCls: "text-slate-900 dark:text-slate-100",
      sub: `Jarak ${formatNumber(telemetry.trackedDistance, 0)} km`
    }
  ];

  const cardsHtml = metricCards
    .map(
      (card) => `
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
        <p class="text-xs font-medium text-slate-500 dark:text-slate-400">${card.label}</p>
        <p class="mt-1 text-base font-bold ${card.valueCls} tabular-nums">${escapeHtml(
          card.value
        )}</p>
        <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">${escapeHtml(card.sub)}</p>
      </div>
    `
    )
    .join("");

  container.innerHTML = `
    ${barHtml}
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">${cardsHtml}</div>
  `;
}
