import { isRecoveryUrl } from "../utils/dom.js";
import { normalizeAuthError } from "./auth-errors.js";
import { getSupabaseClient } from "./supabase-client.js";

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

async function getSession() {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw normalizeAuthError(error, "Gagal memeriksa sesi login.");
  return data.session;
}

/**
 * Guards a protected page.
 *
 * A recovery link can land on any page (Supabase falls back to the project's
 * Site URL when `redirect_to` is not allowlisted), so a `PASSWORD_RECOVERY`
 * session must be sent to the password form instead of the dashboard.
 *
 * The recovery intent is read from the URL *before* the client is created:
 * `createClient()` starts `_initialize()`, which consumes the hash
 * (`window.location.hash = ""`) and only later emits `PASSWORD_RECOVERY` from a
 * `setTimeout(..., 0)`, so neither the hash nor the event is reliable afterwards.
 *
 * @param {string} [loginPath="./login.html"]
 */
export async function requireAuth(loginPath = "./login.html") {
  const isRecoveryFlow = isRecoveryUrl(window.location.hash, window.location.search);

  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw normalizeAuthError(error, "Gagal memeriksa sesi login.");

  if (isRecoveryFlow) {
    window.location.replace(`${loginPath}#type=recovery`);
    throw new Error("AUTH_REDIRECT");
  }

  if (!data.session?.user) {
    window.location.replace(loginPath);
    throw new Error("AUTH_REDIRECT");
  }
  return data.session.user;
}

/**
 * @param {string} [dashboardPath="./index.html"]
 * @param {{ isRecoveryFlow?: boolean }} [options]
 */
export async function redirectIfAuthenticated(
  dashboardPath = "./index.html",
  { isRecoveryFlow = false } = {}
) {
  if (isRecoveryFlow) return null;
  if (isRecoveryUrl(window.location.hash, window.location.search)) {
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
