import {
  BADGE_LABELS_ID,
  VEHICLE_TYPE_BADGE,
  evaluateComponentRules,
  filterRulesByVehicleType,
  getFallbackBaselineDate,
  getVehicleMotorType
} from "../../utils/component-rules.js";
import { formatDateID, formatDurationDaysID, getLocalTodayIso } from "../../utils/date.js";
import { escapeHtml, qs } from "../../utils/dom.js";
import { formatNumber } from "../../utils/metrics.js";

/**
 * Maps wear percentage against rule thresholds to Tailwind bar & text classes.
 *
 * @param {number} wearPct
 * @param {number} warnPct
 * @param {number} critPct
 * @param {boolean} hasServiceHistory
 * @returns {{ barColor: string, textColor: string }}
 */
function resolveWearSeverityStyles(wearPct, warnPct, critPct, hasServiceHistory) {
  if (wearPct >= 100 || wearPct >= critPct) {
    return { barColor: "bg-rose-500", textColor: "text-rose-700 font-semibold" };
  }
  if (wearPct >= warnPct) {
    return { barColor: "bg-amber-500", textColor: "text-amber-700 font-semibold" };
  }
  return {
    barColor: hasServiceHistory ? "bg-emerald-500" : "bg-sky-500",
    textColor: hasServiceHistory
      ? "text-emerald-700 font-semibold"
      : "text-sky-700 font-semibold"
  };
}

/**
 * Renders a single wear metric progress block (KM or Time).
 *
 * @param {{
 *   prefix: string,
 *   statusText: string,
 *   rightText: string,
 *   wearPct: number,
 *   warnPct: number,
 *   critPct: number,
 *   hasServiceHistory: boolean,
 *   subLine: string
 * }} params
 * @returns {string}
 */
function renderWearMetricRow({
  prefix,
  statusText,
  rightText,
  wearPct,
  warnPct,
  critPct,
  hasServiceHistory,
  subLine
}) {
  const barWidthPct = Math.min(100, Math.max(4, Math.round(wearPct)));
  const style = resolveWearSeverityStyles(wearPct, warnPct, critPct, hasServiceHistory);

  return `
    <div class="space-y-1">
      <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <span class="${style.textColor} tabular-nums">${escapeHtml(prefix)}: ${escapeHtml(
          statusText
        )}</span>
        <span class="text-[11px] text-slate-500 tabular-nums">${escapeHtml(rightText)}</span>
      </div>
      <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
        <div class="${style.barColor} h-full rounded-full transition-all" style="width: ${barWidthPct}%"></div>
      </div>
      <p class="text-[11px] text-slate-400 tabular-nums break-words">${escapeHtml(subLine)}</p>
    </div>
  `;
}

/**
 * @param {import("../../types.js").VehicleComponentRule[]} profileRules
 * @param {string} selectedBadgeFilter
 * @returns {string} normalized badge filter
 */
export function renderComponentBadgeFilter(profileRules, selectedBadgeFilter) {
  const select = /** @type {HTMLSelectElement | null} */ (qs("#component-badge-filter"));
  const badges = [...new Set(profileRules.map((r) => r.badge_label))];
  const nextFilter =
    selectedBadgeFilter !== "ALL" && !badges.includes(selectedBadgeFilter)
      ? "ALL"
      : selectedBadgeFilter;

  if (!select) return nextFilter;

  select.innerHTML = [
    `<option value="ALL">Semua Grup (${profileRules.length})</option>`,
    ...badges.map((badge) => {
      const label = BADGE_LABELS_ID[badge] || badge;
      const selected = nextFilter === badge ? "selected" : "";
      return `<option value="${escapeHtml(badge)}" ${selected}>${escapeHtml(label)}</option>`;
    })
  ].join("");

  return nextFilter;
}

/**
 * Renders the component rules & wear matrix sorted by highest wear percentage.
 *
 * @param {{
 *   vehicle: import("../../types.js").Vehicle | null,
 *   fuelLogs: import("../../types.js").FuelLog[],
 *   maintenanceLogs: import("../../types.js").MaintenanceLog[],
 *   componentRules: import("../../types.js").VehicleComponentRule[],
 *   currentOdometer: number,
 *   isAdmin: boolean,
 *   selectedVehicleTypeFilter: string,
 *   selectedBadgeFilter: string
 * }} params
 */
export function renderComponentRulesSection({
  vehicle,
  fuelLogs,
  maintenanceLogs,
  componentRules,
  currentOdometer,
  isAdmin,
  selectedVehicleTypeFilter,
  selectedBadgeFilter
}) {
  const grid = qs("#component-rules-grid");
  const countBadge = qs("#component-rules-count");
  const subtitleEl = qs("#component-rules-subtitle");
  if (!grid) return;

  const initialOdo = Number(vehicle?.initial_odometer_km ?? 0);
  const runningOdo = Math.max(Number(currentOdometer) || 0, initialOdo);
  const todayStr = getLocalTodayIso();
  const fallbackBaseDate = getFallbackBaselineDate(vehicle, fuelLogs, maintenanceLogs, todayStr);

  const filterMode = isAdmin ? selectedVehicleTypeFilter : "AUTO";
  const effectiveType = filterMode === "AUTO" ? getVehicleMotorType(vehicle) : filterMode;
  const typeLabelText =
    effectiveType === "matic"
      ? "Motor Matic"
      : effectiveType === "bebek"
        ? "Motor Bebek"
        : "Semua Jenis Motor";

  if (subtitleEl) {
    subtitleEl.innerHTML = `Jenis: <strong class="text-slate-700">${escapeHtml(
      typeLabelText
    )}</strong> • Odometer: <strong class="text-slate-700 tabular-nums">${formatNumber(
      runningOdo,
      0
    )} km</strong> • <span class="text-slate-500">Urutan keausan tertinggi (KM / Bulan)</span>`;
  }

  const profileRules = filterRulesByVehicleType(componentRules, vehicle, filterMode);
  if (!profileRules.length) {
    if (countBadge) countBadge.textContent = "0 item";
    grid.innerHTML = `<p class="col-span-full text-sm text-slate-500">Belum ada komponen untuk ${escapeHtml(
      typeLabelText
    )} di tabel <code>vehicle_component_rules</code>.</p>`;
    return;
  }

  const filtered =
    selectedBadgeFilter === "ALL"
      ? profileRules
      : profileRules.filter((r) => r.badge_label === selectedBadgeFilter);

  if (countBadge) {
    countBadge.textContent = `${filtered.length} komponen`;
  }

  const evaluatedRules = evaluateComponentRules({
    rules: filtered,
    maintenanceLogs,
    runningOdo,
    initialOdo,
    fallbackBaseDate,
    todayIso: todayStr
  });

  grid.innerHTML = evaluatedRules
    .map((item) => {
      const {
        rule,
        matchedLog,
        hasServiceHistory,
        maxKm,
        maxMonths,
        warnPct,
        critPct,
        baseOdo,
        baseDate,
        usedKm,
        targetOdo,
        hasKmIndicator,
        kmWearPct,
        remainingKm,
        spanKm,
        hasTimeIndicator,
        timeWearPct,
        targetDate,
        elapsedDays,
        remainingDays,
        peakWearPct
      } = item;

      const kmSectionHtml =
        hasKmIndicator && targetOdo !== null
          ? renderWearMetricRow({
              prefix: "Jarak",
              statusText:
                remainingKm < 0
                  ? `Lewat ${formatNumber(Math.abs(remainingKm), 0)} km`
                  : `Sisa ${formatNumber(remainingKm, 0)} km`,
              rightText: `${formatNumber(usedKm, 0)} / ${formatNumber(spanKm, 0)} km`,
              wearPct: kmWearPct,
              warnPct,
              critPct,
              hasServiceHistory,
              subLine: matchedLog
                ? `Servis ${formatNumber(baseOdo, 0)} km • Target ${formatNumber(targetOdo, 0)} km`
                : `Target ${formatNumber(targetOdo, 0)} km`
            })
          : "";

      const timeSectionHtml = hasTimeIndicator
        ? renderWearMetricRow({
            prefix: "Waktu",
            statusText:
              remainingDays < 0
                ? `Lewat ${formatDurationDaysID(Math.abs(remainingDays))}`
                : remainingDays === 0
                  ? "Jatuh tempo hari ini"
                  : `Sisa ${formatDurationDaysID(remainingDays)}`,
            rightText: `${formatDurationDaysID(elapsedDays)} / ${maxMonths} bln`,
            wearPct: timeWearPct,
            warnPct,
            critPct,
            hasServiceHistory,
            subLine: `${matchedLog ? "Servis" : "Mulai"} ${formatDateID(
              baseDate
            )} • Target ${formatDateID(targetDate)}`
          })
        : "";

      let fallbackHtml = "";
      if (!hasKmIndicator && !hasTimeIndicator) {
        fallbackHtml = matchedLog
          ? `<div class="flex flex-wrap items-center justify-between gap-2 text-slate-600 tabular-nums">
              <span class="font-medium">Terakhir: ${formatNumber(baseOdo, 0)} km</span>
              <span class="text-[11px] text-slate-400">${escapeHtml(
                formatDateID(matchedLog.logged_at)
              )}</span>
            </div>`
          : `<div class="flex flex-wrap items-center justify-between gap-2 text-slate-500 tabular-nums">
              <span>Odo berjalan: ${formatNumber(runningOdo, 0)} km</span>
              <span class="text-[11px] text-slate-400">Tanpa batas baku</span>
            </div>`;
      }

      let wearBadgeHtml = "";
      if (peakWearPct >= 0) {
        const roundedPeak = Math.round(peakWearPct);
        const isCrit = peakWearPct >= critPct || peakWearPct >= 100;
        const isWarn = peakWearPct >= warnPct;
        const isTimeLimiting = timeWearPct > kmWearPct;

        const badgeCls = isCrit
          ? "bg-rose-100 text-rose-700"
          : isWarn
            ? "bg-amber-100 text-amber-800"
            : "bg-slate-200/80 text-slate-700";

        const badgeText = isWarn
          ? `${roundedPeak}% • ${isTimeLimiting ? "Batas Waktu" : "Batas KM"}`
          : `${roundedPeak}%`;

        wearBadgeHtml = `<span class="rounded-md px-2 py-0.5 text-[10px] font-bold tabular-nums ${badgeCls}">${badgeText}</span>`;
      }

      /** @type {string[]} */
      const intervalBadges = [];
      if (maxKm > 0) intervalBadges.push(`${formatNumber(maxKm, 0)} km`);
      if (maxMonths > 0) intervalBadges.push(`${maxMonths} bln`);
      const intervalSummaryHtml = intervalBadges.length
        ? `<p class="mt-1.5 text-[11px] font-medium text-slate-500 tabular-nums">Interval: Tiap ${escapeHtml(
            intervalBadges.join(" • ")
          )}</p>`
        : "";

      const normalizedRuleType = String(rule.vehicle_type || "all").trim().toLowerCase();
      const typeInfo = VEHICLE_TYPE_BADGE[normalizedRuleType] || VEHICLE_TYPE_BADGE.all;

      const quickActionHtml = isAdmin
        ? `<button
            type="button"
            data-log-rule-id="${escapeHtml(rule.id)}"
            class="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800 transition"
          >
            + Servis
          </button>`
        : "";

      const cardBorderCls =
        peakWearPct >= 100 || peakWearPct >= critPct
          ? "border-rose-200 bg-rose-50/30"
          : peakWearPct >= warnPct
            ? "border-amber-200 bg-amber-50/30"
            : "border-slate-200 bg-slate-50/70";

      return `
        <div class="flex min-w-0 flex-col justify-between rounded-xl border p-3.5 ${cardBorderCls}">
          <div class="min-w-0">
            <div class="flex items-start justify-between gap-2">
              <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <span class="rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${typeInfo.cls}">
                  ${escapeHtml(typeInfo.label)}
                </span>
                <span class="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700 break-all">
                  ${escapeHtml(rule.badge_label)}
                </span>
                ${wearBadgeHtml}
              </div>
              ${quickActionHtml}
            </div>
            <p class="mt-2 text-sm font-bold text-slate-900 break-words">${escapeHtml(
              rule.category_name
            )}</p>
            ${
              rule.description
                ? `<p class="mt-0.5 line-clamp-2 text-xs text-slate-500 break-words">${escapeHtml(
                    rule.description
                  )}</p>`
                : ""
            }
            ${intervalSummaryHtml}
          </div>
          <div class="mt-3 space-y-2.5 border-t border-slate-200/70 pt-2.5 text-xs">
            ${kmSectionHtml}
            ${timeSectionHtml}
            ${fallbackHtml}
          </div>
        </div>
      `;
    })
    .join("");
}
