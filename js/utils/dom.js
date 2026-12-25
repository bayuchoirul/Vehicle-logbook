const STORAGE_VEHICLE_KEY = "vehicle_logbook_active_vehicle_id";

/**
 * @param {string} selector
 * @param {ParentNode} [root=document]
 * @returns {Element | null}
 */
export function qs(selector, root = document) {
  return root.querySelector(selector);
}

/**
 * @param {string} selector
 * @param {string} value
 */
export function setInputValue(selector, value) {
  const el = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (qs(selector));
  if (el) el.value = value;
}

/**
 * @param {string} selector
 * @param {string} value
 */
export function setText(selector, value) {
  const el = qs(selector);
  if (el) el.textContent = String(value);
}

/**
 * @param {string} selector
 * @param {string} html
 */
export function setHtml(selector, html) {
  const el = qs(selector);
  if (el) el.innerHTML = html;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * @param {HTMLButtonElement | null} button
 * @param {boolean} isLoading
 * @param {string} [loadingText="Menyimpan..."]
 */
export function setButtonLoading(button, isLoading, loadingText = "Menyimpan...") {
  if (!button) return;
  if (isLoading) {
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent || "";
    }
    button.disabled = true;
    button.textContent = loadingText;
  } else {
    button.disabled = false;
    if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
    }
  }
}

/**
 * True when the user asked their OS for reduced motion. Animations are skipped
 * entirely in that case rather than shortened, so nothing depends on a timer.
 *
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Opens a modal with its entrance transition.
 *
 * `hidden` is removed first so the element can be laid out, then `data-state`
 * flips on the next frame — a transition cannot run from `display: none`.
 *
 * @param {string} modalId
 */
export function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.dataset.state = "closed";

  const settle = () => {
    modal.dataset.state = "open";
  };
  if (prefersReducedMotion()) {
    settle();
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(settle));
}

/**
 * Closes a modal after its exit transition, then hides it.
 *
 * The `hidden` class is only applied once the fade finishes, otherwise the
 * element would vanish mid-animation. A timeout backs up `transitionend` so a
 * modal still closes when the transition never fires (background tab, reduced
 * motion, interrupted paint).
 *
 * @param {string} modalId
 */
export function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  const finish = () => {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
    delete modal.dataset.state;
  };

  if (prefersReducedMotion() || modal.classList.contains("hidden")) {
    finish();
    return;
  }

  modal.dataset.state = "closed";
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    modal.removeEventListener("transitionend", onEnd);
    finish();
  };
  const onEnd = (/** @type {TransitionEvent} */ event) => {
    if (event.target === modal) once();
  };

  modal.addEventListener("transitionend", onEnd);
  setTimeout(once, 260);
}

/**
 * @param {string} modalId
 * @param {string} message
 */
export function setModalError(modalId, message) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  const errBox = modal.querySelector("[data-modal-error]");
  if (!errBox) return;

  if (!message) {
    errBox.classList.add("hidden");
    errBox.textContent = "";
  } else {
    errBox.textContent = message;
    errBox.classList.remove("hidden");
  }
}

/**
 * Wraps modal form submissions with an optional guard, error clearing, loading state,
 * and unified error/toast handling.
 *
 * @param {{
 *   modalId: string,
 *   buttonSelector: string,
 *   fallbackError: string,
 *   guard?: () => boolean,
 *   onSubmit: (formData: FormData, form: HTMLFormElement) => Promise<void>
 * }} config
 * @returns {(event: SubmitEvent) => Promise<void>}
 */
export function createModalSubmitHandler({
  modalId,
  buttonSelector,
  fallbackError,
  guard,
  onSubmit
}) {
  return async (/** @type {SubmitEvent} */ event) => {
    event.preventDefault();
    if (guard && !guard()) return;

    setModalError(modalId, "");
    const form = /** @type {HTMLFormElement} */ (event.target);
    const submitBtn = /** @type {HTMLButtonElement | null} */ (qs(buttonSelector));
    setButtonLoading(submitBtn, true);

    try {
      await onSubmit(new FormData(form), form);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : String(/** @type {any} */ (err)?.message || "").trim() || fallbackError;
      setModalError(modalId, msg);
      showToast(msg, "error");
    } finally {
      setButtonLoading(submitBtn, false);
    }
  };
}

export function bindModalDismissHandlers() {
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-close-modal");
      if (targetId) closeModal(targetId);
    });
  });

  document.querySelectorAll("[data-modal-backdrop]").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop && backdrop.id) {
        closeModal(backdrop.id);
      }
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      document.querySelectorAll("[data-modal-backdrop]:not(.hidden)").forEach((m) => {
        if (m.id) closeModal(m.id);
      });
    }
  });
}

/**
 * @param {string} message
 * @param {"success" | "error" | "info"} [type="info"]
 */
export function showToast(message, type = "info") {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  const palette =
    type === "error"
      ? "border-rose-200 bg-rose-600 text-white"
      : type === "success"
        ? "border-emerald-200 bg-emerald-600 text-white"
        : "border-slate-700 bg-slate-900 text-white";

  toast.className = `rounded-xl border px-4 py-3 text-sm font-medium shadow-lg transition-all ${palette}`;
  toast.textContent = message;
  if (!prefersReducedMotion()) {
    toast.style.animation = "toast-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both";
  }
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("opacity-0", "translate-y-1");
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}

/**
 * Cascades an entrance animation over a set of elements.
 *
 * Each element gets `--reveal-index` so the CSS delay staggers them; without it
 * a grid of twelve cards would all animate on the same frame and read as a
 * single flash. Elements already revealed are skipped, so re-rendering a panel
 * does not replay the animation.
 *
 * @param {string | Element[]} target CSS selector or explicit elements
 * @param {{ selector?: string, stagger?: number }} [options]
 * @returns {number} how many elements were animated
 */
export function revealStagger(target, options = {}) {
  const stagger = options.stagger ?? 45;
  const elements =
    typeof target === "string"
      ? Array.from(document.querySelectorAll(target))
      : Array.isArray(target)
        ? target
        : [];

  if (prefersReducedMotion()) {
    for (const el of elements) el.classList.add("reveal");
    return elements.length;
  }

  let index = 0;
  for (const el of elements) {
    if (!(el instanceof HTMLElement)) continue;
    if (el.dataset.revealed === "true") continue;
    el.dataset.revealed = "true";
    el.style.setProperty("--reveal-index", String(index));
    el.style.animationDelay = `${index * stagger}ms`;
    el.classList.add("reveal");
    index += 1;
  }
  return index;
}

/**
 * Shows one panel and hides the rest, fading the visible one in.
 *
 * Used by the log page's List/Calendar/Trips switch so changing view reads as a
 * transition instead of an instant swap.
 *
 * @param {Array<Element | null>} panels
 * @param {Element | null} active
 * @returns {void}
 */
export function swapView(panels, active) {
  for (const panel of panels) {
    if (!panel) continue;
    const isActive = panel === active;
    panel.classList.toggle("hidden", !isActive);
    panel.classList.remove("view-enter");
  }
  if (!active || prefersReducedMotion()) return;
  // Force a reflow so the animation restarts even when the same panel is shown
  // twice in a row.
  void /** @type {HTMLElement} */ (active).offsetWidth;
  active.classList.add("view-enter");
}

/**
 * Displays the user's email along with an Admin / Read-Only badge in #user-email.
 *
 * @param {string} email
 * @param {boolean} isAdmin
 */
export function renderUserRoleBadge(email, isAdmin) {
  const emailEl = qs("#user-email");
  if (!emailEl) return;

  const badge = isAdmin
    ? `<span class="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Admin</span>`
    : `<span class="ml-1.5 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">Read-Only</span>`;

  emailEl.innerHTML = `${escapeHtml(email || "")}${badge}`;
}

/**
 * Reads and clears Supabase auth error parameters from window.location.hash.
 *
 * @returns {string | null}
 */
export function consumeUrlAuthError() {
  const hash = window.location.hash || "";
  if (!hash.includes("error=")) return null;

  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const errorCode = params.get("error_code") || "";
  const errorDesc = params.get("error_description") || "";

  window.history.replaceState(null, "", window.location.pathname + window.location.search);

  if (errorCode === "otp_expired" || errorDesc.toLowerCase().includes("expired")) {
    return "Tautan verifikasi atau reset kata sandi sudah kedaluwarsa atau telah digunakan.";
  }
  if (errorDesc) {
    const normalized = errorDesc.replace(/\+/g, " ");
    try {
      return decodeURIComponent(normalized);
    } catch {
      return normalized;
    }
  }
  return null;
}

/**
 * Detects a Supabase recovery link (`#type=recovery` or `?type=recovery`).
 *
 * Must be evaluated before the Supabase client initializes: with
 * `detectSessionInUrl` enabled the client consumes the hash and clears it, so a
 * later check would no longer see `type=recovery`.
 *
 * @param {string} [hash]
 * @param {string} [search]
 * @returns {boolean}
 */
export function isRecoveryUrl(hash = "", search = "") {
  return (
    String(hash || "").includes("type=recovery") ||
    String(search || "").includes("type=recovery")
  );
}

/**
 * Builds the absolute URL of the password form for a recovery link.
 *
 * Supabase ignores a `redirect_to` that is not allowlisted and falls back to the
 * project's Site URL, so the link can land on a different deployment. When a
 * canonical origin is configured, the recovery session is forwarded there so the
 * password is changed on the domain the user actually uses.
 *
 * @param {string} currentOrigin e.g. `https://geartrack-bike-logbook-chibateam.vercel.app`
 * @param {string} canonicalOrigin configured origin, may be empty
 * @param {string} [loginPath="./login.html"]
 * @returns {string} absolute URL, or "" when the current origin is already canonical
 */
export function resolveRecoveryRedirect(currentOrigin, canonicalOrigin, loginPath = "./login.html") {
  const target = String(canonicalOrigin || "").trim().replace(/\/+$/, "");
  if (!target) return "";

  const current = String(currentOrigin || "").trim().replace(/\/+$/, "");
  if (!current || current.toLowerCase() === target.toLowerCase()) return "";

  const path = String(loginPath || "./login.html").replace(/^\.?\//, "");
  return `${target}/${path}#type=recovery`;
}

/**
 * Binds a vehicle `<select>` so switching it updates the active vehicle and runs
 * the page's own reload.
 *
 * @param {string} selector
 * @param {{
 *   state: { activeVehicleId: string },
 *   onSwitch: (vehicleId: string) => void | Promise<void>
 * }} options
 * @returns {void}
 */
export function bindVehicleSelector(selector, { state, onSwitch }) {
  qs(selector)?.addEventListener("change", async (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    state.activeVehicleId = select.value;
    await onSwitch(select.value);
  });
}

/**
 * Resolves the initial active vehicle ID from localStorage (falling back to the first vehicle).
 *
 * @param {import("../types.js").Vehicle[]} vehicles
 * @returns {string}
 */
export function resolveInitialVehicleId(vehicles) {
  if (!vehicles.length) return "";
  const savedId = localStorage.getItem(STORAGE_VEHICLE_KEY) || "";
  if (savedId && vehicles.some((v) => v.id === savedId)) {
    return savedId;
  }
  return vehicles[0].id;
}

/**
 * Persists the active vehicle ID to localStorage.
 *
 * @param {string} vehicleId
 */
export function saveActiveVehicleId(vehicleId) {
  if (vehicleId) {
    localStorage.setItem(STORAGE_VEHICLE_KEY, vehicleId);
  }
}

/**
 * Populates a vehicle <select> element with the given vehicles.
 *
 * @param {HTMLSelectElement | null} selectEl
 * @param {import("../types.js").Vehicle[]} vehicles
 * @param {string} activeVehicleId
 */
export function populateVehicleSelect(selectEl, vehicles, activeVehicleId) {
  if (!selectEl) return;
  if (!vehicles.length) {
    selectEl.innerHTML = `<option value="">Belum ada kendaraan</option>`;
    return;
  }
  selectEl.innerHTML = vehicles
    .map((v) => {
      const label = v.plate_number ? `${v.name} (${v.plate_number})` : v.name;
      const selected = v.id === activeVehicleId ? "selected" : "";
      return `<option value="${escapeHtml(v.id)}" ${selected}>${escapeHtml(label)}</option>`;
    })
    .join("");
}

/**
 * Triggers a browser download of in-memory text content.
 *
 * @param {string} filename
 * @param {string} content
 * @param {string} [mimeType="text/plain;charset=utf-8;"]
 */
export function triggerTextFileDownload(filename, content, mimeType = "text/plain;charset=utf-8;") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
