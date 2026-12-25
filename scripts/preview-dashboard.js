// Fills the dashboard with sample data for visual checks. Loaded only by the
// local preview server, never by the app.
import { initCollapsibleSections } from "../js/utils/collapsible.js";
import { initLanguageToggle } from "../js/utils/i18n.js";
import { initThemeToggle } from "../js/utils/theme.js";

const set = (selector, text) => {
  const el = document.querySelector(selector);
  if (el) el.textContent = text;
};

const html = (selector, markup) => {
  const el = document.querySelector(selector);
  if (el) el.innerHTML = markup;
};

set("#summary-vehicle-name", "Honda Vario 160");
html(
  "#summary-vehicle-meta",
  `<span class="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold ring-1 ring-white/20">B 1234 XYZ</span>
   <span class="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold ring-1 ring-white/20">Matic</span>
   <span class="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold ring-1 ring-white/20">Pertamax</span>`
);
set("#summary-odometer", "13.100 km");
set("#summary-avg-kmpl", "36,42 km/L");
set("#kpi-avg-kmpl", "36,42");
set("#kpi-last-kmpl", "Terakhir 37,50 km/L");
set("#kpi-odometer", "13.100 km");
set("#kpi-distance", "Jarak tercatat: 1.100 km · ~420 km/bln");
set("#kpi-fuel-total", "Rp 465.000");
set("#kpi-fuel-meta", "31,00 L • Rp 423 / km");
set("#kpi-maint-total", "Rp 285.000");
set("#kpi-maint-meta", "Rp 259 / km");
set("#kpi-tank-range", "200 km");
set("#vehicle-meta-badge", "B 1234 XYZ · Matic");

html(
  "#service-reminders-list",
  `<div class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10">
     <p class="text-xs font-bold text-rose-800 dark:text-rose-300">Ganti oli mesin — terlambat 2 hari</p>
     <p class="text-[11px] text-rose-700/80 dark:text-rose-300/80">Jadwal 22 Des 2026 · odometer 13.060 km</p>
   </div>
   <div class="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-500/30 dark:bg-amber-500/10">
     <p class="text-xs font-bold text-amber-900 dark:text-amber-300">Pajak STNK — H-12</p>
     <p class="text-[11px] text-amber-800/80 dark:text-amber-300/80">Jatuh tempo 5 Jan 2027</p>
   </div>`
);

html(
  "#recent-activity-list",
  [
    ["BBM", "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", "Pertalite • 3,10 L", "03 Des 2026 • 13.060 km • Pertamina Cinere", "Rp 46.500"],
    ["Servis", "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", "Ganti Oli Mesin", "05 Des 2026 • 13.100 km • AHASS", "Rp 85.000"]
  ]
    .map(
      ([kind, tone, title, meta, cost]) => `
      <div class="flex items-start justify-between gap-2.5 py-3 sm:items-center sm:gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${tone}">${kind}</span>
            <p class="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">${title}</p>
          </div>
          <p class="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">${meta}</p>
        </div>
        <p class="shrink-0 text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">${cost}</p>
      </div>`
    )
    .join("")
);

html(
  "#trip-summary",
  [
    ["Perjalanan", "12x", ""],
    ["Total Jarak", "318 km", ""],
    ["Rata-rata", "26,5 km", "Terjauh 62 km"],
    ["Biaya/km", "Rp 1.412", "Feb: turun 8%"]
  ]
    .map(
      ([label, value, hint]) => `
      <div class="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <p class="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">${label}</p>
        <p class="mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">${value}</p>
        ${hint ? `<p class="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">${hint}</p>` : ""}
      </div>`
    )
    .join("")
);

html(
  "#trip-trend",
  [
    ["Feb 2026", 100, "120 km", "Rp 1.412/km"],
    ["Jan 2026", 78, "94 km", "Rp 1.535/km"],
    ["Des 2025", 52, "62 km", "Rp 1.498/km"]
  ]
    .map(
      ([month, pct, km, cost]) => `
      <div class="flex items-center gap-2">
        <span class="w-16 shrink-0 text-[10px] font-semibold text-slate-500 dark:text-slate-400">${month}</span>
        <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div class="h-full rounded-full bg-indigo-500" style="width: ${pct}%"></div>
        </div>
        <span class="w-14 shrink-0 text-right text-[10px] font-semibold text-slate-700 tabular-nums dark:text-slate-300">${km}</span>
        <span class="w-20 shrink-0 text-right text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">${cost}</span>
      </div>`
    )
    .join("")
);

html(
  "#trip-list",
  [
    ["Rumah → Kantor", "18 Feb 2026 • 18,5 km • 0,51 L", "Rp 6.885"],
    ["Rumah → Bandung", "14 Feb 2026 • 62,0 km • 1,70 L", "Rp 22.950"],
    ["Kantor → AHASS", "09 Feb 2026 • 7,2 km • 0,20 L", "Rp 2.700"]
  ]
    .map(
      ([route, meta, cost]) => `
      <div class="flex items-start justify-between gap-2 py-2.5">
        <div class="min-w-0">
          <p class="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">${route}</p>
          <p class="mt-0.5 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">${meta}</p>
        </div>
        <p class="shrink-0 text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">${cost}</p>
      </div>`
    )
    .join("")
);

html(
  "#fuel-consumption-body",
  `<div class="grid grid-cols-1 gap-3 lg:grid-cols-3">
     <div class="rounded-xl bg-gradient-to-br from-sky-600 to-indigo-700 p-4 text-white dark:from-slate-800 dark:to-slate-900 dark:ring-1 dark:ring-white/10">
       <p class="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-100/80">Efisiensi Rata-Rata</p>
       <p class="mt-1 text-3xl font-bold tabular-nums">36,42 <span class="text-sm font-semibold text-sky-100/90">km/L</span></p>
       <p class="mt-1 text-[11px] text-sky-100/80 tabular-nums">2,75 L/100 km</p>
     </div>
     <div class="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
       <p class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Tren km/L per Segmen</p>
       <svg viewBox="0 0 360 140" class="mt-1 h-36 w-full" role="img" aria-label="Tren efisiensi">
         <path d="M34,110 L120,80 L206,60 L292,40 L346,30" fill="none" stroke="#059669" stroke-width="2" />
       </svg>
     </div>
   </div>`
);

html(
  "#efficiency-trend-chart",
  `<div class="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
     <div class="h-full rounded-full bg-emerald-500" style="width: 72%"></div>
   </div>
   <p class="text-[11px] text-slate-500 dark:text-slate-400">Rata-rata 36,42 km/L dari 8 segmen</p>`
);
html(
  "#monthly-spend-chart",
  ["Des 2026", "Nov 2026", "Okt 2026"]
    .map(
      (label, index) => `
      <div class="space-y-1">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-slate-700 dark:text-slate-300">${label}</span>
          <span class="font-semibold text-slate-800 tabular-nums dark:text-slate-200">Rp ${(465 - index * 60).toString()}.000</span>
        </div>
        <div class="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div class="bg-sky-500" style="width: ${70 - index * 12}%"></div>
          <div class="bg-amber-500" style="width: ${20 - index * 4}%"></div>
        </div>
      </div>`
    )
    .join("")
);
html(
  "#operational-cost-breakdown",
  `<div class="space-y-1">
     <div class="flex items-center justify-between text-xs">
       <span class="text-slate-600 dark:text-slate-300">BBM</span>
       <span class="font-bold text-slate-900 tabular-nums dark:text-slate-100">Rp 423/km</span>
     </div>
     <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
       <div class="h-full rounded-full bg-sky-500" style="width: 62%"></div>
     </div>
   </div>`
);
set("#operational-cost-rhythm-badge", "Rp 682/km");
html(
  "#nearby-stations-body",
  `<div class="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
     <p class="text-xs font-semibold text-slate-800 dark:text-slate-100">Pertamina Cinere</p>
     <p class="text-[11px] text-slate-500 dark:text-slate-400">1,2 km · Pertalite</p>
   </div>`
);
set("#fuel-brand-total", "31,00 L");
html(
  "#fuel-brand-breakdown",
  `<div class="space-y-1">
     <div class="flex items-center justify-between text-xs">
       <span class="font-semibold text-slate-700 dark:text-slate-300">Pertalite</span>
       <span class="font-bold text-slate-900 tabular-nums dark:text-slate-100">68%</span>
     </div>
     <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
       <div class="h-full rounded-full bg-sky-500" style="width: 68%"></div>
     </div>
   </div>`
);
html(
  "#tco-summary",
  [
    ["Total biaya", "Rp 750.000"],
    ["Rp / km", "Rp 682"],
    ["Km / hari", "14 km"],
    ["Proyeksi tahun", "Rp 9.000.000"]
  ]
    .map(
      ([label, value]) => `
      <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">${label}</p>
        <p class="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">${value}</p>
      </div>`
    )
    .join("")
);
set("#forecast-rate-badge", "14 km/hari");
html(
  "#maintenance-forecast-list",
  `<div class="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
     <p class="text-xs font-semibold text-slate-800 dark:text-slate-100">Ganti oli mesin</p>
     <p class="text-[11px] text-slate-500 dark:text-slate-400">Perkiraan 22 Des 2026 · 13.060 km</p>
   </div>`
);
html(
  "#monthly-report-body",
  `<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
     ${[
       ["BBM", "Rp 465.000"],
       ["Servis", "Rp 285.000"],
       ["Jarak", "1.100 km"],
       ["Efisiensi", "36,42 km/L"]
     ]
       .map(
         ([label, value]) => `
       <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
         <p class="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">${label}</p>
         <p class="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">${value}</p>
       </div>`
       )
       .join("")}
   </div>`
);

document.querySelector("#dashboard-main")?.classList.remove("hidden");
document.querySelector("#empty-vehicle-banner")?.classList.add("hidden");

initCollapsibleSections();
initThemeToggle({
  button: document.querySelector("[data-theme-toggle]"),
  metaThemeColor: document.querySelector('meta[name="theme-color"]')
});
initLanguageToggle({
  button: document.querySelector("[data-lang-toggle]"),
  label: document.querySelector("[data-lang-label]")
});

// ?queue=1 seeds the offline queue so the pending panel can be inspected.
if (new URLSearchParams(location.search).get("queue") === "1") {
  const { enqueueLog } = await import("../js/services/offline-queue.js");
  const { createOfflineSyncController } = await import(
    "../js/controllers/dashboard/offline-sync.js"
  );

  enqueueLog({
    kind: "fuel",
    payload: { fuel_brand: "Pertalite", total_cost: 46500, station_name: "Pertamina Cinere" },
    loggedAt: "2026-12-24"
  });
  enqueueLog({
    kind: "fuel",
    payload: { fuel_brand: "Pertamax", total_cost: 63000, station_name: "Shell Fatmawati" },
    loggedAt: "2026-12-23"
  });

  const controller = createOfflineSyncController({ onSynced: async () => {} });
  controller.renderBanner();
}

// ?theme=dark|light forces a theme for screenshot checks.
const forcedTheme = new URLSearchParams(location.search).get("theme");
if (forcedTheme === "dark" || forcedTheme === "light") {
  document.documentElement.classList.toggle("dark", forcedTheme === "dark");
}

// ?diag=1 records every element wider than the viewport, for overflow checks.
if (new URLSearchParams(location.search).get("diag") === "1") {
  const viewport = document.documentElement.clientWidth;
  const offenders = [];
  for (const el of document.querySelectorAll("body *")) {
    const rect = el.getBoundingClientRect();
    if (rect.width > viewport + 1 || rect.right > viewport + 1) {
      offenders.push(
        `${el.tagName.toLowerCase()}#${el.id || "-"}.${String(el.className || "").split(" ")[0]} w=${Math.round(rect.width)} right=${Math.round(rect.right)}`
      );
    }
  }
  document.documentElement.dataset.viewport = String(viewport);
  document.documentElement.dataset.scrollWidth = String(document.documentElement.scrollWidth);
  document.documentElement.dataset.overflow = offenders.slice(0, 25).join(" | ");
}
