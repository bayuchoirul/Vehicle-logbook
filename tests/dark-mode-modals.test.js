import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Guards dark-mode coverage of the dashboard modals. A modal that keeps
 * `bg-white` while the page is dark renders pale text on a white panel, which is
 * unreadable — and nothing else in the test suite would catch it.
 */

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

/**
 * Slices index.html into one block per `id="modal-..."` element.
 *
 * @returns {Map<string, string>}
 */
function modalBlocks() {
  const starts = [...html.matchAll(/id="(modal-[a-z-]+)"/g)];
  const blocks = new Map();
  starts.forEach((m, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].index : html.length;
    blocks.set(m[1], html.slice(m.index, end));
  });
  return blocks;
}

/**
 * Lists form controls inside a modal block that carry no `dark:` variant.
 *
 * @param {string} body
 * @returns {string[]}
 */
function controlsWithoutDark(body) {
  const offenders = [];
  for (const tag of ["input", "select", "textarea", "label"]) {
    const re = new RegExp(`<${tag}\\b[^>]*>`, "gi");
    for (const m of body.matchAll(re)) {
      const el = m[0];
      if (/type="(hidden|file|checkbox)"/i.test(el)) continue;
      if (!/class="/.test(el) || !/dark:/.test(el)) {
        offenders.push(el.slice(0, 80).replace(/\s+/g, " "));
      }
    }
  }
  return offenders;
}

const DARK_MODALS = ["modal-add-fuel", "modal-add-maint", "modal-add-trip"];

test("every dark-mode modal uses a dark panel instead of bg-white", () => {
  const blocks = modalBlocks();
  for (const id of DARK_MODALS) {
    const body = blocks.get(id);
    assert.ok(body, `${id} not found in index.html`);
    assert.match(
      body,
      /rounded-2xl bg-white[^"]*dark:bg-slate-900/,
      `${id} panel is missing dark:bg-slate-900`
    );
  }
});

test("every control in the dark-mode modals has a dark: variant", () => {
  const blocks = modalBlocks();
  for (const id of DARK_MODALS) {
    assert.deepEqual(controlsWithoutDark(blocks.get(id)), [], `${id} has light-only controls`);
  }
});

test("the maintenance modal keeps its amber accent readable in dark mode", () => {
  const body = modalBlocks().get("modal-add-maint");
  assert.match(body, /dark:bg-amber-500\/10 dark:text-amber-300/);
  assert.match(body, /dark:border-amber-500\/40/);
});
