import test from "node:test";
import assert from "node:assert/strict";

/** Minimal element stub that records listeners. */
function makeElement() {
  /** @type {Record<string, Function[]>} */
  const listeners = {};
  return {
    listeners,
    value: "",
    textContent: "",
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    getAttribute() {
      return null;
    },
    addEventListener(type, handler) {
      (listeners[type] ||= []).push(handler);
    }
  };
}

const elements = new Map();

globalThis.document = /** @type {any} */ ({
  querySelector: (selector) => elements.get(selector) ?? null,
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => makeElement(),
  body: { appendChild() {} }
});

const { bindVehicleSelector } = await import("../js/utils/dom.js");

test("bindVehicleSelector updates the active vehicle then runs onSwitch", async () => {
  const select = makeElement();
  elements.set("#vehicle-selector", select);

  const state = { activeVehicleId: "old" };
  /** @type {string[]} */
  const switched = [];
  bindVehicleSelector("#vehicle-selector", {
    state,
    onSwitch: (id) => {
      switched.push(id);
    }
  });

  select.value = "new-id";
  await select.listeners.change[0]({ target: select });

  assert.equal(state.activeVehicleId, "new-id");
  assert.deepEqual(switched, ["new-id"]);
});

test("bindVehicleSelector awaits an async onSwitch", async () => {
  const select = makeElement();
  elements.set("#async-selector", select);

  const state = { activeVehicleId: "" };
  let finished = false;
  bindVehicleSelector("#async-selector", {
    state,
    onSwitch: async () => {
      await Promise.resolve();
      finished = true;
    }
  });

  select.value = "v2";
  await select.listeners.change[0]({ target: select });

  assert.equal(state.activeVehicleId, "v2");
  assert.equal(finished, true);
});

test("bindVehicleSelector tolerates a missing select", () => {
  elements.delete("#missing-selector");
  assert.doesNotThrow(() =>
    bindVehicleSelector("#missing-selector", { state: { activeVehicleId: "" }, onSwitch() {} })
  );
});
