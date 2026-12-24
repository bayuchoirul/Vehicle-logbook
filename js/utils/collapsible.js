/**
 * Collapsible dashboard sections built on native `<details>`. Heavy analytics
 * cards start closed on phones so the page stays short, and open on wide
 * screens where there is room for them.
 *
 * @module utils/collapsible
 */

export const COLLAPSIBLE_SELECTOR = "details[data-collapsible]";
export const COLLAPSIBLE_ACTION_SELECTOR = "[data-collapsible-action]";

/**
 * Opens or closes every collapsible section.
 *
 * @param {boolean} open
 * @param {ParentNode} [root=document]
 * @returns {number} number of sections touched
 */
export function setCollapsibleSectionsOpen(open, root = document) {
  const sections = Array.from(root.querySelectorAll(COLLAPSIBLE_SELECTOR));
  for (const section of sections) {
    /** @type {HTMLDetailsElement} */ (section).open = Boolean(open);
  }
  return sections.length;
}

/**
 * Applies the breakpoint default and keeps it in sync when the viewport crosses
 * it. Manual toggles survive until the breakpoint changes again.
 *
 * @param {{ desktopMinWidth?: number, root?: ParentNode, matchMedia?: typeof window.matchMedia }} [options]
 * @returns {() => void} teardown
 */
export function initCollapsibleSections({
  desktopMinWidth = 1024,
  root = document,
  matchMedia = window.matchMedia.bind(window)
} = {}) {
  const query = matchMedia(`(min-width: ${desktopMinWidth}px)`);
  const apply = () => setCollapsibleSectionsOpen(query.matches, root);

  apply();
  query.addEventListener("change", apply);

  return () => query.removeEventListener("change", apply);
}

/**
 * Stops clicks on action buttons inside a `<summary>` from toggling the section.
 *
 * @param {ParentNode} [root=document]
 * @returns {void}
 */
export function bindCollapsibleActionGuards(root = document) {
  root.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    const action = target?.closest?.(COLLAPSIBLE_ACTION_SELECTOR);
    if (!action) return;
    if (!action.closest("summary")) return;
    event.preventDefault();
    event.stopPropagation();
  });
}
