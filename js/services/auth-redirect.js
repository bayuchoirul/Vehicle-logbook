/**
 * Redirect target for Supabase auth emails (signup confirmation, password
 * recovery).
 *
 * Kept in its own module with no imports so it can be unit-tested under
 * `node:test`: `auth-service.js` pulls in `supabase-client.js`, which imports the
 * Supabase client from a CDN URL that Node cannot resolve.
 *
 * @module services/auth-redirect
 */

/**
 * Absolute URL of the login page on the given origin.
 *
 * Extensionless on purpose: `vercel.json` sets `cleanUrls: true` and rewrites
 * `/login` to `/login.html`, so `/login.html` would cost an extra 308 hop and
 * drift from the documented route. Supabase only honours this value when the
 * origin is listed under Authentication → URL Configuration → Redirect URLs.
 *
 * @param {string} [origin] defaults to the current browser origin
 * @returns {string}
 */
export function resolveAuthRedirect(origin = globalThis.window?.location?.origin || "") {
  return `${String(origin || "").replace(/\/+$/, "")}/login`;
}
