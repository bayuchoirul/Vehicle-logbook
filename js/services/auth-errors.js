/**
 * Localized Supabase auth error mapping.
 *
 * Supabase returns HTTP 400 for most credential problems (for example
 * `POST /auth/v1/token?grant_type=password` answers
 * `{"code":400,"error_code":"invalid_credentials","msg":"Invalid login credentials"}`).
 * The browser always logs that 400 in the console, so the only thing the app can
 * control is the message shown to the user. Matching on `error.code` first keeps
 * that message stable even when Supabase rewords its English `message`.
 */

/** @type {Record<string, string>} */
const CODE_MESSAGES = {
  invalid_credentials: "Email atau kata sandi tidak sesuai.",
  email_not_confirmed: "Email belum dikonfirmasi. Silakan cek kotak masuk atau folder spam Anda.",
  email_exists: "Email ini sudah terdaftar. Silakan masuk atau gunakan fitur lupa kata sandi.",
  user_already_exists:
    "Email ini sudah terdaftar. Silakan masuk atau gunakan fitur lupa kata sandi.",
  weak_password: "Kata sandi terlalu lemah. Gunakan minimal 6 karakter.",
  same_password: "Kata sandi baru harus berbeda dari kata sandi sebelumnya.",
  email_provider_disabled: "Login dengan email sedang dinonaktifkan pada proyek ini.",
  provider_disabled: "Login dengan email sedang dinonaktifkan pada proyek ini.",
  signup_disabled: "Pendaftaran akun baru sedang dinonaktifkan.",
  user_banned: "Akun ini diblokir. Silakan hubungi administrator.",
  over_request_rate_limit: "Terlalu banyak percobaan. Silakan tunggu beberapa menit lalu coba lagi.",
  over_email_send_rate_limit:
    "Terlalu banyak percobaan. Silakan tunggu beberapa menit lalu coba lagi.",
  session_not_found: "Sesi login sudah berakhir. Silakan masuk kembali.",
  refresh_token_not_found: "Sesi login sudah berakhir. Silakan masuk kembali.",
  otp_expired: "Tautan verifikasi atau reset kata sandi sudah kedaluwarsa atau telah digunakan."
};

/** @type {[string, string][]} */
const MESSAGE_MAPPINGS = [
  ["invalid login credentials", CODE_MESSAGES.invalid_credentials],
  ["email not confirmed", CODE_MESSAGES.email_not_confirmed],
  ["user already registered", CODE_MESSAGES.email_exists],
  ["already registered", CODE_MESSAGES.email_exists],
  ["password should be at least", "Kata sandi minimal harus terdiri dari 6 karakter."],
  ["password is too weak", CODE_MESSAGES.weak_password],
  ["should be different from the old password", CODE_MESSAGES.same_password],
  ["email logins are disabled", CODE_MESSAGES.email_provider_disabled],
  ["signups not allowed", CODE_MESSAGES.signup_disabled],
  ["user is banned", CODE_MESSAGES.user_banned],
  ["rate limit", CODE_MESSAGES.over_request_rate_limit],
  ["session from session_id claim in jwt does not exist", CODE_MESSAGES.session_not_found],
  ["invalid refresh token", CODE_MESSAGES.refresh_token_not_found]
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
  if (code && CODE_MESSAGES[code]) {
    return new Error(CODE_MESSAGES[code]);
  }

  const raw = readErrorMessage(error);
  const lower = raw.toLowerCase();
  for (const [needle, localizedMessage] of MESSAGE_MAPPINGS) {
    if (lower.includes(needle)) {
      return new Error(localizedMessage);
    }
  }

  return new Error(raw || fallback);
}
