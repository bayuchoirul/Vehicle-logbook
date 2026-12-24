import test from "node:test";
import assert from "node:assert/strict";

const {
  COLLAPSIBLE_SELECTOR,
  bindCollapsibleActionGuards,
  initCollapsibleSections,
  setCollapsibleSectionsOpen
} = await import("../js/utils/collapsible.js");

/**
 * @param {number} count
 * @returns {{ sections: Array<{ open: boolean }>, root: any }}
 */
function fakeRoot(count) {
  const sections = Array.from({ length: count }, () => ({ open: false }));
  return {
    sections,
    root: {
      querySelectorAll: (selector) => (selector === COLLAPSIBLE_SELECTOR ? sections : [])
    }
  };
}

test("setCollapsibleSectionsOpen opens every section and reports the count", () => {
  const { sections, root } = fakeRoot(3);

  assert.equal(setCollapsibleSectionsOpen(true, root), 3);
  assert.deepEqual(
    sections.map((section) => section.open),
    [true, true, true]
  );
});

test("setCollapsibleSectionsOpen closes every section", () => {
  const { sections, root } = fakeRoot(2);
  sections.forEach((section) => {
    section.open = true;
  });

  assert.equal(setCollapsibleSectionsOpen(false, root), 2);
  assert.deepEqual(
    sections.map((section) => section.open),
    [false, false]
  );
});

test("initCollapsibleSections keeps sections closed on phones", () => {
  const { sections, root } = fakeRoot(2);
  const listeners = [];
  /** @type {any} */
  const matchMedia = (query) => ({
    matches: false,
    query,
    addEventListener: (type, handler) => listeners.push({ type, handler }),
    removeEventListener: () => {}
  });

  initCollapsibleSections({ root, matchMedia });

  assert.deepEqual(
    sections.map((section) => section.open),
    [false, false]
  );
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0].type, "change");
});

test("initCollapsibleSections opens sections on desktop and follows breakpoint changes", () => {
  const { sections, root } = fakeRoot(2);
  let handler = null;
  /** @type {any} */
  const query = {
    matches: true,
    addEventListener: (_type, next) => {
      handler = next;
    },
    removeEventListener: () => {}
  };

  initCollapsibleSections({ root, matchMedia: () => query });

  assert.deepEqual(
    sections.map((section) => section.open),
    [true, true]
  );

  query.matches = false;
  /** @type {any} */ (handler)();

  assert.deepEqual(
    sections.map((section) => section.open),
    [false, false]
  );
});

test("initCollapsibleSections returns a teardown that removes the listener", () => {
  const { root } = fakeRoot(1);
  let removed = 0;
  /** @type {any} */
  const query = {
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {
      removed += 1;
    }
  };

  const teardown = initCollapsibleSections({ root, matchMedia: () => query });
  teardown();

  assert.equal(removed, 1);
});

test("bindCollapsibleActionGuards blocks summary toggling for action buttons", () => {
  let handler = null;
  /** @type {any} */
  const root = {
    addEventListener: (type, next) => {
      if (type === "click") handler = next;
    }
  };

  bindCollapsibleActionGuards(root);

  const summary = { tag: "summary" };
  const action = {
    closest: (selector) => (selector === "summary" ? summary : null)
  };
  const target = {
    closest: (selector) => (selector === "[data-collapsible-action]" ? action : null)
  };

  let prevented = 0;
  let stopped = 0;
  /** @type {any} */ (handler)({
    target,
    preventDefault: () => {
      prevented += 1;
    },
    stopPropagation: () => {
      stopped += 1;
    }
  });

  assert.equal(prevented, 1);
  assert.equal(stopped, 1);
});

test("bindCollapsibleActionGuards ignores clicks outside a summary", () => {
  let handler = null;
  /** @type {any} */
  const root = {
    addEventListener: (type, next) => {
      if (type === "click") handler = next;
    }
  };

  bindCollapsibleActionGuards(root);

  const action = { closest: () => null };
  const target = {
    closest: (selector) => (selector === "[data-collapsible-action]" ? action : null)
  };

  let prevented = 0;
  /** @type {any} */ (handler)({
    target,
    preventDefault: () => {
      prevented += 1;
    },
    stopPropagation: () => {}
  });

  assert.equal(prevented, 0);
});
