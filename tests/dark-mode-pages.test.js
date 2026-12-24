import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Guards dark-mode coverage of the two secondary pages (Riwayat Log and
 * Aturan & Komponen). Both pages are separate documents, so the dashboard's
 * theme wiring does not reach them: without their own pre-paint script the
 * `dark` class is never added and every panel stays white.
 */

const pages = {
  "logs.html": readFileSync(new URL("../logs.html", import.meta.url), "utf8"),
  "components.html": readFileSync(new URL("../components.html", import.meta.url), "utf8")
};

/**
 * Lists elements whose class attribute paints a white surface but carries no
 * `dark:` variant, which would stay bright on a dark page.
 *
 * @param {string} html
 * @returns {string[]}
 */
function lightOnlySurfaces(html) {
  const offenders = [];
  for (const match of html.matchAll(/<[a-z][^>]*class="([^"]*)"/gi)) {
    const classes = match[1];
    // `bg-white/15` and friends are translucent overlays on the gradient hero,
    // which stay correct in both themes; only opaque white surfaces matter.
    if (!/\bbg-white\b(?!\/)/.test(classes)) continue;
    if (/\bdark:/.test(classes)) continue;
    offenders.push(match[0].slice(0, 90).replace(/\s+/g, " "));
  }
  return offenders;
}

test("both secondary pages apply the stored theme before first paint", () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.match(html, /vehicle-logbook-theme/, `${name} has no pre-paint theme script`);
    assert.match(
      html,
      /documentElement\.classList\.add\("dark"\)/,
      `${name} never adds the dark class`
    );
    assert.match(html, /data-theme-toggle/, `${name} has no theme toggle button`);
  }
});

test("page shell, header and cards switch to a dark surface", () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.match(html, /<html[^>]*class="[^"]*dark:bg-slate-950/, `${name} html is light-only`);
    assert.match(html, /<body[^>]*class="[^"]*dark:bg-slate-950/, `${name} body is light-only`);
    assert.match(
      html,
      /<header[^>]*class="[^"]*dark:bg-slate-900\/95/,
      `${name} header is light-only`
    );
    assert.match(html, /dark:border-slate-800/, `${name} has no dark borders`);
  }
});

test("no white surface is left without a dark variant", () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.deepEqual(lightOnlySurfaces(html), [], `${name} has light-only surfaces`);
  }
});

test("every form control on the secondary pages has a dark variant", () => {
  for (const [name, html] of Object.entries(pages)) {
    const offenders = [];
    for (const match of html.matchAll(/<(input|select|textarea|label)\b[^>]*>/gi)) {
      const el = match[0];
      if (/type="(hidden|file)"/i.test(el)) continue;
      if (!/class="/.test(el) || !/dark:/.test(el)) {
        offenders.push(el.slice(0, 90).replace(/\s+/g, " "));
      }
    }
    assert.deepEqual(offenders, [], `${name} has light-only controls`);
  }
});

test("the log list rows and admin actions carry dark variants", () => {
  const source = readFileSync(
    new URL("../js/controllers/logs-controller.js", import.meta.url),
    "utf8"
  );

  assert.match(source, /dark:bg-sky-500\/10 dark:text-sky-300/, "edit action is light-only");
  assert.match(source, /dark:bg-rose-500\/10 dark:text-rose-300/, "delete action is light-only");
  assert.match(source, /text-sm font-bold text-slate-900 dark:text-slate-100/, "row title");
  assert.match(source, /text-xs text-slate-500 dark:text-slate-400/, "row meta line");
});

test("the calendar renders dark cells, header and reminder rows", async () => {
  const { renderLogCalendar, renderReminderRow } = await import(
    "../js/components/log-calendar.js"
  );

  const html = renderLogCalendar({
    monthKey: "2026-12",
    todayIso: "2026-12-24",
    selectedDate: null,
    showReminders: true,
    entries: [],
    renderEntryRow: () => "",
    renderReminderRow: () => ""
  });

  assert.match(html, /dark:bg-slate-900/, "calendar cells are light-only");
  assert.match(html, /dark:border-slate-800/, "calendar borders are light-only");
  assert.match(html, /dark:bg-slate-800/, "calendar controls are light-only");

  const reminder = renderReminderRow(
    {
      id: "r1",
      date: "2026-12-30",
      kind: "reminder",
      title: "Ganti Oli",
      label: "Jatuh tempo",
      cost: 0,
      reminder: true,
      tone: "amber",
      action: "oil",
      actionRuleId: "r-oil",
      whatsappUrl: ""
    },
    "2026-12-24"
  );

  assert.match(reminder, /dark:text-slate-100/, "reminder title is light-only");
  assert.match(reminder, /dark:bg-amber-500\/15 dark:text-amber-300/, "reminder pill");
});

test("the component rule cards carry dark variants", async () => {
  const { buildRuleGroupCards, renderReminderCard } = await import(
    "../js/controllers/components/rules-view.js"
  );

  const rules = [
    {
      id: "r-oil",
      vehicle_type: "all",
      badge_label: "ENGINE",
      category_name: "Oli Mesin",
      description: "Oli harian",
      default_max_km: 2500,
      default_max_months: 1,
      warn_threshold_pct: 75,
      crit_threshold_pct: 90
    }
  ];

  const groups = buildRuleGroupCards(rules, { ENGINE: "Mesin" });
  assert.match(groups, /dark:border-slate-800 dark:bg-slate-950\/40/, "group card surface");
  assert.match(groups, /dark:divide-slate-800/, "group card dividers");
  assert.match(groups, /dark:bg-sky-500\/15 dark:text-sky-300/, "interval chip");

  const card = renderReminderCard({
    ruleId: "r-oil",
    categoryName: "Oli Mesin",
    badgeLabel: "ENGINE",
    vehicleType: "all",
    description: "",
    maxKm: 2500,
    maxMonths: 1,
    hasServiceHistory: true,
    lastServiceDate: "2026-12-01",
    lastServiceOdo: 12000,
    nextDueKm: 14500,
    remainingKm: 500,
    nextDueDate: "2027-01-01",
    remainingDays: 8,
    peakWearPct: 80,
    severityRank: 1,
    status: "due-soon"
  });

  assert.match(card, /dark:text-slate-100/, "reminder card title");
  assert.match(card, /dark:bg-slate-700/, "wear bar track");
});
