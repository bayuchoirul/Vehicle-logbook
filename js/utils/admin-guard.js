import { showToast } from "./dom.js";

/**
 * Single admin gate shared by every page controller. Read-only users get one
 * consistent toast instead of each controller re-implementing the check.
 *
 * @module utils/admin-guard
 */

/**
 * @param {boolean} isAdmin
 * @param {string} message
 * @returns {boolean} true when the action may proceed
 */
export function ensureAdmin(isAdmin, message) {
  if (isAdmin) return true;
  showToast(message, "error");
  return false;
}
