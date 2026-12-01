import { getSupabaseClient } from "./supabase-client.js";

const AUTH_ERROR_MAPPINGS = [
  ["invalid login credentials", "Email atau kata sandi tidak sesuai."],
  [
    "email not confirmed",
    "Email belum dikonfirmasi. Silakan cek kotak masuk atau folder spam Anda."
  ],
  [
    "user already registered",
    "Email ini sudah terdaftar. Silakan masuk atau gunakan fitur lupa kata sandi."
  ],
  ["password should be at least", "Kata sandi minimal harus terdiri dari 6 karakter."],
  ["rate limit", "Terlalu banyak percobaan. Silakan tunggu beberapa menit lalu coba lagi."]
];

/**
 * Checks whether the authenticated Supabase user holds the 'admin' role
 * inside immutable app_metadata.
 *
 * @param {{ app_metadata?: Record<string, any> } | null | undefined} user
 * @returns {boolean}
 */
export function isAdminUser(user) {
  if (!user) return false;
  const appRole = String(user.app_metadata?.role || "").trim().toLowerCase();
  return appRole === "admin";
}

/**
 * Translates common Supabase auth error messages into localized user-facing errors.
 *
 * @param {unknown} error
 * @param {string} fallback
 * @returns {Error}
 */
export function normalizeAuthError(error, fallback) {
  const raw =
    error && typeof error === "object" && "message" in error
      ? String(error.message)
      : fallback;

  const lower = raw.toLowerCase();
  for (const [needle, localizedMessage] of AUTH_ERROR_MAPPINGS) {
    if (lower.includes(needle)) {
      return new Error(localizedMessage);
    }
  }
  return new Error(raw || fallback);
}

/**
 * @param {string} email
 * @param {string} password
 */
export async function signInWithPassword(email, password) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(email || "").trim(),
    password: String(password || "")
  });
  if (error) throw normalizeAuthError(error, "Gagal masuk ke akun.");
  return data;
}

/**
 * @param {string} email
 * @param {string} password
 */
export async function signUpWithEmail(email, password) {
  const supabase = await getSupabaseClient();
  const redirectTo = `${window.location.origin}/login.html`;
  const { data, error } = await supabase.auth.signUp({
    email: String(email || "").trim(),
    password: String(password || ""),
    options: { emailRedirectTo: redirectTo }
  });
  if (error) throw normalizeAuthError(error, "Gagal mendaftarkan akun baru.");
  return data;
}

/**
 * @param {string} email
 */
export async function sendPasswordResetEmail(email) {
  const supabase = await getSupabaseClient();
  const redirectTo = `${window.location.origin}/login.html`;
  const { error } = await supabase.auth.resetPasswordForEmail(String(email || "").trim(), {
    redirectTo
  });
  if (error) throw normalizeAuthError(error, "Gagal mengirim tautan pemulihan kata sandi.");
}

/**
 * @param {string} newPassword
 */
export async function updateUserPassword(newPassword) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.updateUser({
    password: String(newPassword || "")
  });
  if (error) throw normalizeAuthError(error, "Gagal memperbarui kata sandi.");
  return data;
}

/**
 * @param {(event: string, session: any) => void} callback
 */
export async function onAuthStateChange(callback) {
  const supabase = await getSupabaseClient();
  return supabase.auth.onAuthStateChange(callback);
}

export async function getSession() {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw normalizeAuthError(error, "Gagal memeriksa sesi login.");
  return data.session;
}

/**
 * @param {string} [loginPath="./login.html"]
 */
export async function requireAuth(loginPath = "./login.html") {
  const session = await getSession();
  if (!session?.user) {
    window.location.replace(loginPath);
    throw new Error("AUTH_REDIRECT");
  }
  return session.user;
}

/**
 * @param {string} [dashboardPath="./index.html"]
 */
export async function redirectIfAuthenticated(dashboardPath = "./index.html") {
  const hash = window.location.hash || "";
  const search = window.location.search || "";
  if (hash.includes("type=recovery") || search.includes("type=recovery")) {
    return null;
  }

  const session = await getSession();
  if (session?.user) {
    window.location.replace(dashboardPath);
    return session.user;
  }
  return null;
}

/**
 * @param {string} [loginPath="./login.html"]
 */
export async function signOut(loginPath = "./login.html") {
  const supabase = await getSupabaseClient();
  await supabase.auth.signOut();
  window.location.replace(loginPath);
}
