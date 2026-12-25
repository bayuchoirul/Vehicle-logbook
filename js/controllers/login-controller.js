import {
  onAuthStateChange,
  redirectIfAuthenticated,
  sendPasswordResetEmail,
  signInWithPassword,
  signUpWithEmail,
  updateUserPassword
} from "../services/auth-service.js";
import { consumeUrlAuthError, isRecoveryUrl, qs, setButtonLoading } from "../utils/dom.js";
import { initLanguageToggle, t } from "../utils/i18n.js";

const LAST_EMAIL_STORAGE_KEY = "vehicle_logbook_last_email";

const TAB_ACTIVE_CLASS = "rounded-lg bg-white py-2 text-sm font-semibold text-slate-900 shadow-xs transition";
const TAB_INACTIVE_CLASS = "rounded-lg py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 transition";

const MODE_CONFIG = {
  signin: {
    panel: "#form-auth",
    showTabs: true,
    heading: "Selamat Datang",
    subheading: "Masuk untuk memantau konsumsi BBM & riwayat servis kendaraan."
  },
  signup: {
    panel: "#form-auth",
    showTabs: true,
    heading: "Buat Akun Baru",
    subheading: "Daftar gratis untuk mencatat seluruh riwayat kendaraan Anda."
  },
  reset: {
    panel: "#form-reset-request",
    showTabs: false,
    heading: "Reset Kata Sandi",
    subheading: "Masukkan email terdaftar untuk menerima tautan pemulihan."
  },
  recovery: {
    panel: "#form-update-password",
    showTabs: false,
    heading: "Atur Kata Sandi Baru",
    subheading: "Buat kata sandi baru untuk mengamankan akun Vehicle Logbook Anda."
  },
  "forgot-email": {
    panel: "#panel-forgot-email",
    showTabs: false,
    heading: "Pemulihan Email Akun",
    subheading: "Panduan menemukan alamat email yang terhubung ke akun Anda."
  }
};

/** @type {keyof typeof MODE_CONFIG} */
let currentMode = "signin";

/**
 * @param {string} email
 * @returns {string}
 */
function maskEmail(email) {
  const clean = String(email || "").trim();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return "";
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

/**
 * @param {string} message
 * @param {"error" | "success" | "info"} [kind="info"]
 */
function showBanner(message, kind = "info") {
  const banner = qs("#auth-banner");
  if (!banner) return;

  if (!message) {
    banner.classList.add("hidden");
    banner.textContent = "";
    return;
  }

  banner.className = "mb-4 rounded-xl border px-3.5 py-2.5 text-sm font-medium";
  if (kind === "error") {
    banner.classList.add("border-rose-200", "bg-rose-50", "text-rose-700");
  } else if (kind === "success") {
    banner.classList.add("border-emerald-200", "bg-emerald-50", "text-emerald-700");
  } else {
    banner.classList.add("border-sky-200", "bg-sky-50", "text-sky-800");
  }
  banner.textContent = message;
  banner.classList.remove("hidden");
}

/**
 * @param {keyof typeof MODE_CONFIG} mode
 */
function setAuthMode(mode) {
  currentMode = mode;
  showBanner("");

  const config = MODE_CONFIG[mode];
  const heading = qs("#auth-heading");
  const subheading = qs("#auth-subheading");
  if (heading) heading.textContent = config.heading;
  if (subheading) subheading.textContent = config.subheading;

  qs("#auth-tabs")?.classList.toggle("hidden", !config.showTabs);
  ["#form-auth", "#form-reset-request", "#form-update-password", "#panel-forgot-email"].forEach(
    (selector) => {
      qs(selector)?.classList.toggle("hidden", selector !== config.panel);
    }
  );

  if (mode === "signin" || mode === "signup") {
    const isSignin = mode === "signin";
    const authSubmitBtn = qs("#btn-auth-submit");
    const pwInput = /** @type {HTMLInputElement | null} */ (qs("#auth-password"));
    const tabSignin = qs("#tab-signin");
    const tabSignup = qs("#tab-signup");

    if (authSubmitBtn) {
      authSubmitBtn.textContent = isSignin ? "Masuk ke Logbook" : "Daftar Akun";
    }
    if (pwInput) {
      pwInput.autocomplete = isSignin ? "current-password" : "new-password";
    }
    qs("#btn-forgot-password")?.classList.toggle("hidden", !isSignin);
    qs("#btn-forgot-email")?.classList.toggle("hidden", !isSignin);

    if (tabSignin && tabSignup) {
      tabSignin.className = isSignin ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS;
      tabSignup.className = !isSignin ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS;
    }
    return;
  }

  if (mode === "reset") {
    const emailInput = /** @type {HTMLInputElement | null} */ (qs("#auth-email"));
    const resetInput = /** @type {HTMLInputElement | null} */ (qs("#reset-email"));
    if (resetInput && emailInput?.value) {
      resetInput.value = emailInput.value.trim();
    }
    return;
  }

  if (mode === "forgot-email") {
    const savedEmail = localStorage.getItem(LAST_EMAIL_STORAGE_KEY) || "";
    const box = qs("#remembered-email-box");
    const maskedEl = qs("#remembered-email-masked");
    if (savedEmail && box && maskedEl) {
      maskedEl.textContent = maskEmail(savedEmail);
      box.classList.remove("hidden");
    } else {
      box?.classList.add("hidden");
    }
  }
}

/**
 * @param {string} selector
 * @param {boolean} [trim=false]
 * @returns {string}
 */
function getInputValue(selector, trim = false) {
  const value = String(/** @type {HTMLInputElement | null} */ (qs(selector))?.value || "");
  return trim ? value.trim() : value;
}

function bindEvents() {
  qs("#tab-signin")?.addEventListener("click", () => setAuthMode("signin"));
  qs("#tab-signup")?.addEventListener("click", () => setAuthMode("signup"));
  qs("#btn-forgot-password")?.addEventListener("click", () => setAuthMode("reset"));
  qs("#btn-forgot-email")?.addEventListener("click", () => setAuthMode("forgot-email"));

  document.querySelectorAll("[data-back-signin]").forEach((btn) => {
    btn.addEventListener("click", () => setAuthMode("signin"));
  });

  qs("#btn-use-remembered-email")?.addEventListener("click", () => {
    const savedEmail = localStorage.getItem(LAST_EMAIL_STORAGE_KEY) || "";
    setAuthMode("signin");
    const emailInput = /** @type {HTMLInputElement | null} */ (qs("#auth-email"));
    if (emailInput && savedEmail) {
      emailInput.value = savedEmail;
      /** @type {HTMLInputElement | null} */ (qs("#auth-password"))?.focus();
    }
  });

  qs("#form-auth")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showBanner("");

    const email = getInputValue("#auth-email", true);
    const password = getInputValue("#auth-password");
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-auth-submit"));

    setButtonLoading(submitBtn, true);
    try {
      if (currentMode === "signin") {
        await signInWithPassword(email, password);
        localStorage.setItem(LAST_EMAIL_STORAGE_KEY, email);
        window.location.replace("./index.html");
      } else {
        const res = await signUpWithEmail(email, password);
        localStorage.setItem(LAST_EMAIL_STORAGE_KEY, email);
        if (res?.session) {
          window.location.replace("./index.html");
        } else {
          setAuthMode("signin");
          showBanner(t("auth.signupSuccess"), "success");
        }
      }
    } catch (err) {
      showBanner(err instanceof Error ? err.message : t("auth.genericError"), "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  qs("#form-reset-request")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showBanner("");

    const email = getInputValue("#reset-email", true);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs("#btn-reset-submit"));

    setButtonLoading(submitBtn, true);
    try {
      await sendPasswordResetEmail(email);
      localStorage.setItem(LAST_EMAIL_STORAGE_KEY, email);
      showBanner(t("auth.resetSent", { email }), "success");
    } catch (err) {
      showBanner(err instanceof Error ? err.message : t("auth.resetRequestFailed"), "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  qs("#form-update-password")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showBanner("");

    const newPw = getInputValue("#new-password");
    const confirmPw = getInputValue("#confirm-new-password");
    const submitBtn = /** @type {HTMLButtonElement | null} */ (
      qs("#btn-update-password-submit")
    );

    if (newPw !== confirmPw) {
      showBanner("Konfirmasi kata sandi baru tidak cocok.", "error");
      return;
    }

    setButtonLoading(submitBtn, true);
    try {
      await updateUserPassword(newPw);
      showBanner("Kata sandi berhasil diperbarui! Mengalihkan ke dashboard...", "success");
      setTimeout(() => {
        window.location.replace("./index.html");
      }, 1200);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : t("auth.updatePasswordFailed"), "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });
}

async function initLogin() {
  bindEvents();
  initLanguageToggle({
    button: /** @type {HTMLElement | null} */ (qs("[data-lang-toggle]")),
    label: /** @type {HTMLElement | null} */ (qs("[data-lang-label]"))
  });

  const savedEmail = localStorage.getItem(LAST_EMAIL_STORAGE_KEY) || "";
  const emailInput = /** @type {HTMLInputElement | null} */ (qs("#auth-email"));
  if (emailInput && savedEmail && !emailInput.value) {
    emailInput.value = savedEmail;
  }

  const authError = consumeUrlAuthError();
  // Read the recovery intent before the Supabase client initializes: with
  // detectSessionInUrl the client consumes and clears the hash.
  const isRecoveryFlow = isRecoveryUrl(window.location.hash, window.location.search);

  if (isRecoveryFlow) {
    setAuthMode("recovery");
  } else {
    setAuthMode("signin");
  }
  if (authError) {
    showBanner(authError, "error");
  }

  try {
    onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("recovery");
      }
    });

    await redirectIfAuthenticated("./index.html", { isRecoveryFlow });
  } catch (err) {
    showBanner(
      err instanceof Error ? err.message : t("auth.connectionFailed"),
      "error"
    );
  }
}

document.addEventListener("DOMContentLoaded", initLogin);
