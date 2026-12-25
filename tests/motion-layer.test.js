import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

const css = read("src/input.css");
const dom = read("js/utils/dom.js");

test("the motion layer defines the keyframes it references", () => {
  for (const name of ["reveal-up", "view-fade", "skeleton-sweep", "toast-in"]) {
    assert.match(css, new RegExp(`@keyframes ${name}\\s*\\{`), `missing @keyframes ${name}`);
  }
  assert.match(css, /animation:\s*reveal-up/);
  assert.match(css, /animation:\s*view-fade/);
  assert.match(css, /animation:\s*skeleton-sweep/);
});

test("reduced motion neutralises every animation and transition", () => {
  const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.ok(block.length > 0, "no reduced-motion block");
  for (const selector of [".reveal", ".view-enter", ".skeleton::after"]) {
    assert.ok(block.includes(selector), `reduced motion does not cover ${selector}`);
  }
  assert.match(block, /animation:\s*none\s*!important/);
  assert.match(block, /transition:\s*none\s*!important/);
  assert.match(block, /scroll-behavior:\s*auto\s*!important/);
});

test("modals animate the backdrop and the panel, not just the container", () => {
  assert.match(css, /\[data-modal-backdrop\]\s*\{[^}]*transition:\s*opacity/);
  assert.match(css, /\[data-modal-backdrop\]\[data-state="open"\]/);
  assert.match(css, /\[data-modal-backdrop\]\s*>\s*\[data-modal-panel\]/);
  assert.match(css, /translateY\(12px\)\s*scale\(0\.98\)/);
});

test("openModal lays the element out before flipping the transition state", () => {
  const fn = dom.slice(dom.indexOf("export function openModal"));
  const body = fn.slice(0, fn.indexOf("export function closeModal"));
  assert.match(body, /classList\.remove\("hidden"\)/);
  assert.match(body, /dataset\.state = "closed"/);
  assert.match(body, /requestAnimationFrame/);
  assert.match(body, /prefersReducedMotion\(\)/);
});

test("closeModal waits for the exit transition and still hides on a timer", () => {
  const fn = dom.slice(dom.indexOf("export function closeModal"));
  const body = fn.slice(0, fn.indexOf("export function setModalError"));
  assert.match(body, /addEventListener\("transitionend"/);
  assert.match(body, /setTimeout\(once, 260\)/);
  assert.match(body, /classList\.add\("hidden"\)/);
  assert.match(body, /prefersReducedMotion\(\)/);
});

test("revealStagger offsets each element and never replays a revealed one", () => {
  const fn = dom.slice(dom.indexOf("export function revealStagger"));
  const body = fn.slice(0, fn.indexOf("export function swapView"));
  assert.match(body, /--reveal-index/);
  assert.match(body, /animationDelay/);
  assert.match(body, /dataset\.revealed === "true"/);
  assert.match(body, /prefersReducedMotion\(\)/);
});

test("swapView hides the other panels and restarts the fade on the active one", () => {
  const fn = dom.slice(dom.indexOf("export function swapView"));
  const body = fn.slice(0, fn.indexOf("export function setModalError"));
  assert.match(body, /classList\.toggle\("hidden", !isActive\)/);
  assert.match(body, /classList\.remove\("view-enter"\)/);
  assert.match(body, /offsetWidth/);
  assert.match(body, /classList\.add\("view-enter"\)/);
});

test("every modal backdrop in the HTML has a marked panel", () => {
  for (const page of ["index.html", "logs.html", "components.html"]) {
    const html = read(page);
    const backdrops = (html.match(/data-modal-backdrop/g) || []).length;
    const panels = (html.match(/data-modal-panel/g) || []).length;
    assert.equal(panels, backdrops, `${page}: ${backdrops} backdrops but ${panels} panels`);
  }
});

test("the log page swaps views through swapView instead of toggling classes by hand", () => {
  const controller = read("js/controllers/logs-controller.js");
  assert.match(controller, /swapView\(/);
  assert.match(controller, /#logs-list-view/);
  assert.match(controller, /#logs-calendar-view/);
  assert.match(controller, /#logs-trips-view/);
  assert.doesNotMatch(
    controller,
    /qs\("#logs-list-view"\)\?\.classList\.toggle\("hidden"/,
    "the manual toggle should be gone"
  );
});

test("dashboard and components pages cascade their cards on ready", () => {
  assert.match(read("js/controllers/dashboard-controller.js"), /revealStagger\("\.kpi-tile, \.card"\)/);
  assert.match(read("js/controllers/components-controller.js"), /revealStagger\("\.card"\)/);
});
