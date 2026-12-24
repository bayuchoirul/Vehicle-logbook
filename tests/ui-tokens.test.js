import test from "node:test";
import assert from "node:assert/strict";

globalThis.document = /** @type {any} */ ({
  querySelector: () => null,
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {},
    setAttribute() {},
    click() {}
  }),
  body: { appendChild() {} }
});

const { STATUS_TONES, statTile, statusBadge, statusTone } = await import(
  "../js/utils/ui-tokens.js"
);

test("statusTone resolves known statuses and falls back to neutral", () => {
  assert.ok(statusTone("overdue").badge.startsWith("bg-rose-100 text-rose-700"));
  assert.ok(statusTone("due-soon").badge.startsWith("bg-amber-100 text-amber-800"));
  assert.ok(statusTone("scheduled").badge.startsWith("bg-emerald-100 text-emerald-700"));
  assert.ok(statusTone("no-history").badge.startsWith("bg-slate-200/80 text-slate-700"));

  assert.equal(statusTone("unknown-status").badge, STATUS_TONES.neutral.badge);
  assert.equal(statusTone(null).badge, STATUS_TONES.neutral.badge);
  assert.equal(statusTone(undefined).badge, STATUS_TONES.neutral.badge);
});

test("every tone carries a dark-mode variant", () => {
  for (const [key, tone] of Object.entries(STATUS_TONES)) {
    assert.match(tone.badge, /\bdark:/, `${key}.badge needs a dark variant`);
    assert.match(tone.card, /\bdark:/, `${key}.card needs a dark variant`);
  }
});

test("every tone exposes the full set of class slots", () => {
  for (const [key, tone] of Object.entries(STATUS_TONES)) {
    for (const slot of ["badge", "bar", "accent", "card", "label"]) {
      assert.equal(typeof tone[slot], "string", `${key}.${slot} must be a string`);
      assert.ok(tone[slot].length > 0, `${key}.${slot} must not be empty`);
    }
  }
});

test("statusBadge renders an escaped pill with the tone palette", () => {
  const html = statusBadge("overdue", "Terlambat 3 hari");

  assert.match(html, /rounded-full/);
  assert.match(html, /bg-rose-100 text-rose-700/);
  assert.match(html, />Terlambat 3 hari</);

  const escaped = statusBadge("scheduled", "<script>x</script>");
  assert.doesNotMatch(escaped, /<script>/);
  assert.match(escaped, /&lt;script&gt;/);
});

test("statusBadge accepts an extra class for size overrides", () => {
  const html = statusBadge("due-soon", "H-3", "text-[11px]");
  assert.match(html, /text-\[11px\]/);
  assert.match(html, /bg-amber-100 text-amber-800/);
});

test("statTile renders label, value and optional hint", () => {
  const withHint = statTile({ label: "Total Isi", value: "4x", hint: "3 full tank" });
  assert.match(withHint, /Total Isi/);
  assert.match(withHint, />4x</);
  assert.match(withHint, /3 full tank/);

  const withoutHint = statTile({ label: "Rp / km", value: "Rp300" });
  assert.match(withoutHint, /Rp \/ km/);
  assert.doesNotMatch(withoutHint, /text-slate-500">\s*<\/p>/);
});

test("statTile adds an accent bar only when a tone is given", () => {
  const toned = statTile({ label: "A", value: "1", tone: "overdue" });
  assert.match(toned, /absolute inset-x-0 top-0 h-0\.5 bg-rose-500/);

  const plain = statTile({ label: "A", value: "1" });
  assert.doesNotMatch(plain, /absolute inset-x-0 top-0/);
});

test("statTile escapes untrusted content", () => {
  const html = statTile({ label: "<b>L</b>", value: "<i>V</i>", hint: "<u>H</u>" });
  assert.doesNotMatch(html, /<b>|<i>|<u>/);
  assert.match(html, /&lt;b&gt;/);
});
