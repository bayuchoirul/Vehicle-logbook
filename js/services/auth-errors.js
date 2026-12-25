/**
 * Localized Supabase auth error mapping.
 *
 * Supabase returns HTTP 400 for most credential problems (for example
 * `POST /auth/v1/token?grant_type=password` answers
 * `{"code":400,"error_code":"invalid_credentials","msg":"Invalid login credentials"}`).
 * The browser always logs that 400 in the console, so the only thing the app can
 * control is the message shown to the user. Matching on `error.code` first keeps
 * that message stable even when Supabase rewords its English `message`.
 *
 * Messages resolve through `t()`, so they follow the active UI language.
 *
 * @module services/auth-errors
 */

import { t } from "../utils/i18n.js";

/** @type {Record<string, string>} */
const CODE_KEYS = {
  invalid_credentials: "auth.invalidCredentials",
  email_not_confirmed: "auth.emailNotConfirmed",
  email_exists: "auth.emailExists",
  user_already_exists: "auth.emailExists",
  weak_password: "auth.weakPassword",
  same_password: "auth.samePassword",
  email_provider_disabled: "auth.emailDisabled",
  provider_disabled: "auth.emailDisabled",
  signup_disabled: "auth.signupDisabled",
  user_banned: "auth.userBanned",
  over_request_rate_limit: "auth.rateLimited",
  over_email_send_rate_limit: "auth.rateLimited",
  session_not_found: "auth.sessionExpired",
  refresh_token_not_found: "auth.sessionExpired",
  otp_expired: "auth.otpExpired"
};

/** @type {[string, string][]} */
const MESSAGE_KEYS = [
  ["invalid login credentials", "auth.invalidCredentials"],
  ["email not confirmed", "auth.emailNotConfirmed"],
  ["user already registered", "auth.emailExists"],
  ["already registered", "auth.emailExists"],
  ["password should be at least", "auth.passwordTooShort"],
  ["password is too weak", "auth.weakPassword"],
  ["should be different from the old password", "auth.samePassword"],
  ["email logins are disabled", "auth.emailDisabled"],
  ["signups not allowed", "auth.signupDisabled"],
  ["user is banned", "auth.userBanned"],
  ["rate limit", "auth.rateLimited"],
  ["session from session_id claim in jwt does not exist", "auth.sessionExpired"],
  ["invalid refresh token", "auth.sessionExpired"]
];

/**
 * @param {unknown} error
 * @returns {string}
 */
function readErrorCode(error) {
  if (!error || typeof error !== "object") return "";
  const source = /** @type {Record<string, any>} */ (error);
  return String(source.code || source.error_code || "").trim().toLowerCase();
}

/**
 * @param {unknown} error
 * @returns {string}
 */
function readErrorMessage(error) {
  if (!error || typeof error !== "object") return "";
  const source = /** @type {Record<string, any>} */ (error);
  const raw = source.message ?? source.msg ?? source.error_description ?? "";
  return String(raw || "").trim();
}

/**
 * Translates common Supabase auth errors into localized user-facing errors.
 *
 * @param {unknown} error
 * @param {string} fallback
 * @returns {Error}
 */
export function normalizeAuthError(error, fallback) {
  const code = readErrorCode(error);
  if (code && CODE_KEYS[code]) {
    return new Error(t(CODE_KEYS[code]));
  }

  const raw = readErrorMessage(error);
  const lower = raw.toLowerCase();
  for (const [needle, key] of MESSAGE_KEYS) {
    if (lower.includes(needle)) {
      return new Error(t(key));
    }
  }

  return new Error(raw || fallback);
}
