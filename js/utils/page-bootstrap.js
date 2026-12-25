import { isAdminUser, requireAuth, signOut } from "../services/auth-service.js";
import { consumeUrlAuthError, qs, renderUserRoleBadge, showToast } from "./dom.js";
import { initLanguageToggle } from "./i18n.js";
import { initThemeToggle } from "./theme.js";

/**
 * Shared bootstrap for the authenticated, vehicle-scoped pages (dashboard, log
 * history, component rules).
 *
 * Every page previously repeated the same six steps: read a URL auth error,
 * require a session, derive the admin flag, paint the role badge, wire the theme
 * toggle and wire the language toggle. Declaring them once keeps the pages from
 * drifting apart — a fix to the auth guard or the toggle wiring lands everywhere.
 *
 * @module utils/page-bootstrap
 */

/** Thrown by `requireAuth` after it has already redirected the browser. */
const AUTH_REDIRECT = "AUTH_REDIRECT";

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function isAuthRedirect(error) {
  return error instanceof Error && error.message === AUTH_REDIRECT;
}

/**
 * Wires the theme and language toggles using the shared header markup.
 *
 * @returns {void}
 */
export function initPageToggles() {
  initThemeToggle({
    button: /** @type {HTMLElement | null} */ (qs("[data-theme-toggle]")),
    metaThemeColor: qs('meta[name="theme-color"]')
  });
  initLanguageToggle({
    button: /** @type {HTMLElement | null} */ (qs("[data-lang-toggle]")),
    label: /** @type {HTMLElement | null} */ (qs("[data-lang-label]"))
  });
}

/**
 * Binds the header sign-out button.
 *
 * @param {string} [loginPath="./login.html"]
 * @returns {void}
 */
export function bindSignOut(loginPath = "./login.html") {
  qs("#btn-signout")?.addEventListener("click", async () => {
    await signOut(loginPath);
  });
}

/**
 * Runs the shared page bootstrap.
 *
 * `onBind` runs before the toggles are painted so event handlers exist even if a
 * toggle fails to initialize; `onReady` runs afterwards and receives the user.
 *
 * @param {{
 *   state: { isAdmin: boolean },
 *   onBind?: () => void,
 *   onReady: (user: any) => void | Promise<void>,
 *   errorMessage: string,
 *   loginPath?: string
 * }} options
 * @returns {Promise<void>}
 */
export async function bootstrapPage({
  state,
  onBind,
  onReady,
  errorMessage,
  loginPath = "./login.html"
}) {
  const authError = consumeUrlAuthError();
  if (authError) showToast(authError, "error");

  try {
    const user = await requireAuth(loginPath);
    state.isAdmin = isAdminUser(user);
    renderUserRoleBadge(user.email || "", state.isAdmin);

    onBind?.();
    initPageToggles();

    await onReady(user);
  } catch (error) {
    if (isAuthRedirect(error)) return;
    showToast(error instanceof Error ? error.message : errorMessage, "error");
  }
}
