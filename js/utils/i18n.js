/**
 * Bilingual UI (Indonesian / English) for every page.
 *
 * Indonesian is the source language written in the HTML and in the JS modules,
 * so the dictionary is keyed by the Indonesian text itself. Switching to English
 * rewrites text nodes and a few attributes in place; switching back restores the
 * cached originals. A MutationObserver keeps dynamically rendered content (cards,
 * tables, modals) in the active language.
 *
 * @module utils/i18n
 */

export const LANG_STORAGE_KEY = "vehicle-logbook-lang";
export const LANGS = /** @type {const} */ (["id", "en"]);

/**
 * @typedef {"id" | "en"} Lang
 */

/** Attributes whose values are user-visible. */
const TRANSLATED_ATTRIBUTES = ["placeholder", "aria-label", "title", "alt"];

/** Elements whose text must never be rewritten. */
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA"]);

/** @type {Record<string, string>} */
const DICTIONARY_EN = {
  // ---- shared shell ----
  "Vehicle Logbook": "Vehicle Logbook",
  Dashboard: "Dashboard",
  "Riwayat Log": "Log History",
  "Aturan & Komponen": "Rules & Components",
  Keluar: "Sign out",
  "Memuat kendaraan...": "Loading vehicles...",
  "Belum Ada Kendaraan Terdaftar": "No Vehicles Registered Yet",

  // ---- index.html ----
  "Dashboard — Vehicle Logbook": "Dashboard — Vehicle Logbook",
  "Edit Profil": "Edit Profile",
  "+ Kendaraan": "+ Vehicle",
  "Tambahkan motor atau mobil pertama Anda untuk mulai memantau konsumsi BBM dan jadwal perawatan.":
    "Add your first motorcycle or car to start tracking fuel consumption and maintenance schedules.",
  "+ Tambah Kendaraan Pertama": "+ Add Your First Vehicle",
  "Mode offline: catatan disimpan di perangkat.": "Offline mode: records are stored on this device.",
  Sinkronkan: "Sync",
  "Catatan Menunggu Sinkronisasi": "Records Waiting to Sync",
  "Tersimpan di perangkat ini": "Saved on this device",
  "Kendaraan Aktif": "Active Vehicle",
  Efisiensi: "Efficiency",
  "— km/L": "— km/L",
  "Butuh min. 2x full tank": "Needs at least 2 full tanks",
  Odometer: "Odometer",
  "Rata-rata": "Average",
  "Isi BBM": "Add Fuel",
  "Catat Servis": "Log Service",
  "Tambah Perjalanan": "Add Trip",
  "0 km": "0 km",
  "Jarak tercatat: 0 km": "Distance recorded: 0 km",
  "Biaya BBM": "Fuel Cost",
  "Rp 0": "Rp 0",
  "0,00 L • Rp — / km": "0.00 L • Rp — / km",
  "Biaya Servis": "Service Cost",
  "Rp — / km": "Rp — / km",
  "Estimasi Tangki": "Tank Estimate",
  "— km": "— km",
  "Dari kapasitas tangki & km/L": "From tank capacity & km/L",
  "Pengingat Servis, Oli & Pajak": "Service, Oil & Tax Reminders",
  "Jadwal terdekat tampil lebih dulu": "Nearest schedule shown first",
  "Aktifkan Notifikasi": "Enable Notifications",
  "Aktivitas Terbaru": "Recent Activity",
  "Lihat Semua →": "View All →",
  "Perjalanan A → B": "Trip A → B",
  "Jarak tempuh per rute untuk membaca tren konsumsi BBM":
    "Distance per route to read fuel consumption trends",
  "+ Perjalanan": "+ Trip",
  Ringkasan: "Summary",
  Riwayat: "History",
  "Konsumsi BBM — Analisis Rinci": "Fuel Consumption — Detailed Analysis",
  memuat: "loading",
  "Metode full-to-full: jarak dan liter dihitung antar full tank":
    "Full-to-full method: distance and litres are measured between full tanks",
  "Hitung Ulang": "Recalculate",
  "Menyiapkan analisis konsumsi BBM...": "Preparing fuel consumption analysis...",
  "Analitik & Biaya": "Analytics & Costs",
  "Tren efisiensi, pengeluaran 6 bulan, biaya per km, SPBU terdekat, dan distribusi BBM":
    "Efficiency trends, 6-month spending, cost per km, nearby stations, and fuel distribution",
  "Tren Efisiensi BBM": "Fuel Efficiency Trend",
  "Metode full-to-full per pengisian penuh": "Full-to-full method per full fill",
  "Pengeluaran 6 Bulan Terakhir": "Spending Over the Last 6 Months",
  "BBM vs servis per bulan": "Fuel vs service per month",
  "Rincian Biaya Operasional (Rp/km)": "Operating Cost Breakdown (Rp/km)",
  "Biaya jalan BBM vs perawatan per kilometer": "Fuel running cost vs maintenance per kilometre",
  "SPBU Terdekat": "Nearby Fuel Stations",
  "Deteksi SPBU dalam radius 3 km via GPS atau pilih dari riwayat":
    "Detect stations within 3 km via GPS or pick from history",
  "Radius 3 km": "3 km radius",
  "Buka Google Maps": "Open Google Maps",
  "Cari SPBU Terdekat": "Find Nearby Stations",
  "Distribusi Jenis BBM": "Fuel Type Distribution",
  "Porsi biaya & volume per produk": "Cost & volume share per product",
  "Prediksi Ganti Komponen & TCO": "Component Replacement Forecast & TCO",
  "Estimasi tanggal ganti dari rata-rata jarak tempuh harian Anda":
    "Estimated replacement dates from your average daily distance",
  "Laporan BBM & Servis (1 Bulan)": "Fuel & Service Report (1 Month)",
  "Ringkasan pemakaian bensin, perawatan, dan jarak tempuh per bulan":
    "Monthly summary of fuel use, maintenance, and distance",
  "Salin Laporan": "Copy Report",
  "Unduh CSV": "Download CSV",
  Komponen: "Components",
  "Tambah Kendaraan": "Add Vehicle",
  "Nama Kendaraan *": "Vehicle Name *",
  "Jenis Motor *": "Motorcycle Type *",
  Matic: "Automatic",
  Bebek: "Underbone",
  "Nomor Polisi": "License Plate",
  "Nomor WhatsApp Pengingat": "Reminder WhatsApp Number",
  "Pengingat H-3 ganti oli dikirim ke nomor ini.":
    "The 3-day oil change reminder is sent to this number.",
  "BBM Utama": "Primary Fuel",
  "Kapasitas Tangki (L)": "Tank Capacity (L)",
  "Odometer Awal (km)": "Initial Odometer (km)",
  "Jatuh Tempo Pajak STNK": "Vehicle Tax Due Date",
  "Jatuh Tempo Plat 5 Thn": "5-Year Plate Due Date",
  Batal: "Cancel",
  Simpan: "Save",
  "Edit Profil Kendaraan": "Edit Vehicle Profile",
  "Merek / Tipe": "Make / Model",
  "Odometer Terkini (km)": "Current Odometer (km)",
  "Simpan Perubahan": "Save Changes",
  "Catat Pengisian BBM": "Log Fuel Fill-Up",
  "Scan Struk BBM": "Scan Fuel Receipt",
  "Tanggal *": "Date *",
  "Odometer (km) *": "Odometer (km) *",
  "Produk BBM *": "Fuel Product *",
  "Harga / Liter (Rp) *": "Price / Litre (Rp) *",
  "Total Bayar (Rp) *": "Total Paid (Rp) *",
  "Volume:": "Volume:",
  "0,00 L": "0.00 L",
  "20rb": "20k",
  "30rb": "30k",
  "35rb": "35k",
  "40rb": "40k",
  "Nama SPBU (Opsional)": "Station Name (Optional)",
  "Isi penuh (Full Tank) untuk menghitung km/L": "Fill full tank to calculate km/L",
  "Simpan BBM": "Save Fuel",
  "Catat Servis & Perawatan": "Log Service & Maintenance",
  "Scan Nota Bengkel": "Scan Workshop Receipt",
  "Kategori *": "Category *",
  "Ganti Oli Mesin / Gardan": "Engine / Gear Oil Change",
  "Servis CVT / V-Belt / Roller": "CVT / V-Belt / Roller Service",
  "Ban & Tekanan Angin": "Tyres & Pressure",
  "Kampas & Minyak Rem": "Brake Pads & Fluid",
  "Aki & Kelistrikan": "Battery & Electrical",
  "Tune Up & Injeksi": "Tune Up & Injection",
  Lainnya: "Other",
  "Biaya (Rp) *": "Cost (Rp) *",
  "Pekerjaan / Komponen *": "Work / Components *",
  "Bengkel (Opsional)": "Workshop (Optional)",
  "Target Servis Berikutnya (km)": "Next Service Target (km)",
  Terapkan: "Apply",
  "Simpan Servis": "Save Service",
  "Catat rute A ke B agar konsumsi BBM bisa dianalisis per perjalanan.":
    "Log a route from A to B so fuel consumption can be analysed per trip.",
  "Titik A *": "Point A *",
  "Titik B *": "Point B *",
  "Jarak (km) *": "Distance (km) *",
  "Isi odometer awal & akhir untuk menghitung jarak otomatis.":
    "Fill in the start & end odometer to calculate distance automatically.",
  "Odometer Awal": "Start Odometer",
  "Odometer Akhir": "End Odometer",
  Catatan: "Notes",
  "Simpan Perjalanan": "Save Trip",
  "Konfirmasi Pembayaran Pajak": "Confirm Tax Payment",
  "Tanggal Bayar *": "Payment Date *",
  "Jatuh Tempo Baru *": "New Due Date *",
  "Catat biaya pajak ke riwayat pengeluaran kendaraan":
    "Record the tax cost in the vehicle expense history",
  "Total Biaya Pajak (Rp)": "Total Tax Cost (Rp)",
  "Kanal / Samsat": "Channel / Samsat",
  "Simpan Pembayaran": "Save Payment",

  // ---- logs.html ----
  "Riwayat Log — Vehicle Logbook": "Log History — Vehicle Logbook",
  List: "List",
  Kalender: "Calendar",
  Dari: "From",
  Sampai: "To",
  Reset: "Reset",
  "Backup & Restore Data": "Backup & Restore Data",
  "Unduh seluruh kendaraan, log BBM, dan log servis dalam satu file JSON, lalu pulihkan kapan saja.":
    "Download all vehicles, fuel logs, and service logs in one JSON file, then restore them anytime.",
  "Unduh Backup": "Download Backup",
  "Pulihkan dari File": "Restore from File",
  "Tambah Log": "Add Log",
  "Tanggal terisi otomatis dari kalender. Pilih jenis catatan.":
    "The date is filled automatically from the calendar. Choose a record type.",
  Tanggal: "Date",
  "Catat BBM": "Log Fuel",
  "Edit Catatan BBM": "Edit Fuel Record",
  "Nama SPBU": "Station Name",
  "Isi penuh (Full Tank)": "Full tank",
  "Edit Catatan Servis": "Edit Service Record",
  Bengkel: "Workshop",

  // ---- components.html ----
  "Aturan & Komponen — Vehicle Logbook": "Rules & Components — Vehicle Logbook",
  "Semua Grup": "All Groups",
  "Tambahkan kendaraan di Dashboard untuk melihat aturan komponen dan pengingat servis dari riwayat log.":
    "Add a vehicle on the Dashboard to see component rules and service reminders from your log history.",
  "Buka Dashboard": "Open Dashboard",
  "Aturan & Internal Komponen": "Component Rules & Internals",
  "Kesehatan Komponen": "Component Health",
  Terlambat: "Overdue",
  "Lewat jadwal servis": "Past the service schedule",
  "Segera Servis": "Service Soon",
  "≤ 500 km atau ≤ 30 hari": "≤ 500 km or ≤ 30 days",
  Terjadwal: "Scheduled",
  "Masih dalam batas aman": "Still within the safe limit",
  "Tanpa Riwayat": "No History",
  "Belum pernah dicatat": "Never recorded",
  "Pengingat Servis dari Riwayat Log": "Service Reminders from Log History",
  "0 komponen": "0 components",
  "0 aturan": "0 rules",

  // ---- login.html ----
  "Masuk — Vehicle Logbook": "Sign In — Vehicle Logbook",
  "Vehicle Logbook PWA": "Vehicle Logbook PWA",
  "Selamat Datang": "Welcome",
  "Masuk untuk memantau konsumsi BBM & riwayat servis kendaraan.":
    "Sign in to track fuel consumption & vehicle service history.",
  Masuk: "Sign In",
  Daftar: "Sign Up",
  Email: "Email",
  "Lupa email / username?": "Forgot email / username?",
  "Kata Sandi": "Password",
  "Lupa kata sandi?": "Forgot password?",
  "Masuk ke Logbook": "Sign In to Logbook",
  "Email Terdaftar": "Registered Email",
  "Kirim Tautan Reset": "Send Reset Link",
  "← Kembali ke halaman Masuk": "← Back to Sign In",
  "Kata Sandi Baru": "New Password",
  "Konfirmasi Kata Sandi Baru": "Confirm New Password",
  "Simpan Kata Sandi Baru": "Save New Password",
  "Bagaimana cara mengetahui akun saya?": "How do I find my account?",
  "Vehicle Logbook menggunakan alamat": "Vehicle Logbook uses the address",
  "sebagai username masuk.": "as the sign-in username.",
  "Cari di kotak masuk email Anda dengan kata kunci": "Search your email inbox for the keyword",
  atau: "or",
  "Confirm Your Signup": "Confirm Your Signup",
  "Email terakhir yang digunakan di browser ini:": "Last email used in this browser:",
  Gunakan: "Use",

  // ---- aria-labels ----
  "Ganti bahasa ke Inggris": "Switch language to Indonesian",
  "Switch language to Indonesian": "Switch language to Indonesian",
  "Ganti mode terang atau gelap": "Toggle light or dark mode",
  "Filter grup komponen": "Filter component group",
  "Navigasi utama": "Main navigation",
  "Pilih bulan laporan": "Select report month",
  "Pilih kendaraan": "Select vehicle",
  "Tampilan perjalanan": "Trip view",
  "Tanggal akhir": "End date",
  "Tanggal mulai": "Start date",

  // ---- trip history tab ----
  Perjalanan: "Trips",
  "Tidak ada perjalanan yang cocok.": "No matching trips.",
  "Tidak ada catatan BBM atau servis yang cocok.": "No matching fuel or service records.",

  // ---- labels rendered by the dashboard controllers ----
  PERJALANAN: "TRIPS",
  "TOTAL JARAK": "TOTAL DISTANCE",
  "BIAYA/KM": "COST/KM",
  "EFISIENSI RATA-RATA": "AVERAGE EFFICIENCY",
  "Tren km/L per Segmen": "km/L Trend per Segment",
  BBM: "Fuel",
  Servis: "Service",
  "Ganti oli mesin": "Engine oil change",
  "Pajak STNK": "Vehicle tax",
  "Ganti Oli Mesin": "Engine Oil Change",
  "Servis CVT": "CVT Service",
  "Kampas Rem": "Brake Pads",
  "Busi & Filter": "Spark Plugs & Filter",
  "Ban Depan": "Front Tyre",
  "Ban Belakang": "Rear Tyre",
  "Rantai & Gir": "Chain & Sprocket",
  "Aki": "Battery",
  "Oli Gardan": "Gear Oil",
  "Filter Udara": "Air Filter"
};

/**
 * Messages produced by JavaScript (toasts, banners, validation).
 *
 * @type {Record<string, { id: string, en: string }>}
 */
const MESSAGES = {
  "auth.invalidCredentials": {
    id: "Email atau kata sandi tidak sesuai.",
    en: "Incorrect email or password."
  },
  "auth.emailNotConfirmed": {
    id: "Email belum dikonfirmasi. Silakan cek kotak masuk atau folder spam Anda.",
    en: "Email not confirmed yet. Please check your inbox or spam folder."
  },
  "auth.emailExists": {
    id: "Email ini sudah terdaftar. Silakan masuk atau gunakan fitur lupa kata sandi.",
    en: "This email is already registered. Sign in or use the forgot password feature."
  },
  "auth.weakPassword": {
    id: "Kata sandi terlalu lemah. Gunakan minimal 6 karakter.",
    en: "Password is too weak. Use at least 6 characters."
  },
  "auth.passwordTooShort": {
    id: "Kata sandi minimal harus terdiri dari 6 karakter.",
    en: "Password must be at least 6 characters long."
  },
  "auth.samePassword": {
    id: "Kata sandi baru harus berbeda dari kata sandi sebelumnya.",
    en: "The new password must differ from the previous one."
  },
  "auth.emailDisabled": {
    id: "Login dengan email sedang dinonaktifkan pada proyek ini.",
    en: "Email sign-in is disabled for this project."
  },
  "auth.signupDisabled": {
    id: "Pendaftaran akun baru sedang dinonaktifkan.",
    en: "New account sign-up is currently disabled."
  },
  "auth.userBanned": {
    id: "Akun ini diblokir. Silakan hubungi administrator.",
    en: "This account is blocked. Please contact the administrator."
  },
  "auth.rateLimited": {
    id: "Terlalu banyak percobaan. Silakan tunggu beberapa menit lalu coba lagi.",
    en: "Too many attempts. Please wait a few minutes and try again."
  },
  "auth.sessionExpired": {
    id: "Sesi login sudah berakhir. Silakan masuk kembali.",
    en: "Your session has ended. Please sign in again."
  },
  "auth.otpExpired": {
    id: "Tautan verifikasi atau reset kata sandi sudah kedaluwarsa atau telah digunakan.",
    en: "The verification or password reset link has expired or was already used."
  },
  "auth.signInFailed": { id: "Gagal masuk ke akun.", en: "Failed to sign in." },
  "auth.signUpFailed": { id: "Gagal mendaftarkan akun baru.", en: "Failed to create a new account." },
  "auth.resetFailed": {
    id: "Gagal mengirim tautan pemulihan kata sandi.",
    en: "Failed to send the password recovery link."
  },
  "auth.updateFailed": { id: "Gagal memperbarui kata sandi.", en: "Failed to update the password." },
  "auth.sessionCheckFailed": {
    id: "Gagal memeriksa sesi login.",
    en: "Failed to check the sign-in session."
  },
  "auth.connectionFailed": {
    id: "Gagal menghubungkan ke layanan autentikasi.",
    en: "Failed to reach the authentication service."
  },
  "auth.genericError": {
    id: "Terjadi kesalahan autentikasi.",
    en: "An authentication error occurred."
  },
  "auth.signupSuccess": {
    id: "Pendaftaran berhasil! Silakan cek kotak masuk email Anda untuk konfirmasi akun sebelum masuk.",
    en: "Registration successful! Check your inbox to confirm the account before signing in."
  },
  "auth.resetSent": {
    id: "Tautan reset kata sandi telah dikirim ke {email}. Silakan periksa kotak masuk atau spam Anda.",
    en: "A password reset link has been sent to {email}. Please check your inbox or spam folder."
  },
  "auth.passwordUpdated": {
    id: "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.",
    en: "Password updated successfully. Please sign in with your new password."
  },
  "auth.passwordMismatch": {
    id: "Konfirmasi kata sandi tidak cocok.",
    en: "Password confirmation does not match."
  },
  "auth.resetRequestFailed": {
    id: "Gagal mengirim tautan reset.",
    en: "Failed to send the reset link."
  },
  "auth.updatePasswordFailed": {
    id: "Gagal memperbarui kata sandi.",
    en: "Failed to update the password."
  }
};

/** @type {WeakMap<Node, string>} */
const ORIGINAL_TEXT = new WeakMap();
/** @type {WeakMap<Element, Map<string, string>>} */
const ORIGINAL_ATTRIBUTES = new WeakMap();

/** @type {Lang} */
let activeLang = "id";
/** @type {boolean} */
let applying = false;
/** @type {MutationObserver | null} */
let observer = null;
/** @type {string | null} */
let originalTitle = null;

/**
 * @param {unknown} value
 * @returns {Lang}
 */
export function normalizeLang(value) {
  return LANGS.includes(/** @type {any} */ (value)) ? /** @type {Lang} */ (value) : "id";
}

/**
 * @param {Storage | undefined} [storage]
 * @returns {Lang}
 */
export function readStoredLang(storage = safeStorage()) {
  try {
    return normalizeLang(storage?.getItem(LANG_STORAGE_KEY));
  } catch {
    return "id";
  }
}

/**
 * @param {Lang} lang
 * @param {Storage | undefined} [storage]
 * @returns {void}
 */
export function storeLang(lang, storage = safeStorage()) {
  try {
    storage?.setItem(LANG_STORAGE_KEY, normalizeLang(lang));
  } catch {
    /* private mode or quota: the language still applies for this session */
  }
}

/**
 * @returns {Storage | undefined}
 */
function safeStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * @returns {Lang}
 */
export function getLang() {
  return activeLang;
}

/**
 * @param {string} text
 * @returns {string}
 */
function collapse(text) {
  return String(text).replace(/\s+/g, " ").trim();
}

/**
 * Translates a single string, preserving surrounding whitespace.
 *
 * @param {string} text
 * @param {Lang} [lang]
 * @returns {string}
 */
export function translateText(text, lang = activeLang) {
  const raw = String(text ?? "");
  if (lang === "id") return raw;

  const key = collapse(raw);
  if (!key) return raw;

  const hit = DICTIONARY_EN[key];
  if (!hit) return raw;

  const lead = raw.match(/^\s*/)?.[0] ?? "";
  const trail = raw.match(/\s*$/)?.[0] ?? "";
  return `${lead}${hit}${trail}`;
}

/**
 * Resolves a JavaScript message key in the active language.
 *
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 * @param {Lang} [lang]
 * @returns {string}
 */
export function t(key, params = {}, lang = activeLang) {
  const entry = MESSAGES[key];
  if (!entry) return key;
  const template = entry[lang] ?? entry.id;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    name in params ? String(params[name]) : match
  );
}

/**
 * @param {Node} node
 * @param {Lang} lang
 * @returns {void}
 */
function translateTextNode(node, lang) {
  const current = node.nodeValue ?? "";
  let original = ORIGINAL_TEXT.get(node);
  if (original === undefined) {
    original = current;
    ORIGINAL_TEXT.set(node, original);
  }
  const next = translateText(original, lang);
  if (current !== next) node.nodeValue = next;
}

/**
 * @param {Element} element
 * @param {Lang} lang
 * @returns {void}
 */
function translateAttributes(element, lang) {
  for (const attr of TRANSLATED_ATTRIBUTES) {
    if (!element.hasAttribute(attr)) continue;

    let originals = ORIGINAL_ATTRIBUTES.get(element);
    if (!originals) {
      originals = new Map();
      ORIGINAL_ATTRIBUTES.set(element, originals);
    }

    const current = element.getAttribute(attr) ?? "";
    if (!originals.has(attr)) originals.set(attr, current);

    const next = translateText(originals.get(attr) ?? "", lang);
    if (current !== next) element.setAttribute(attr, next);
  }
}

/**
 * Applies the language to a subtree.
 *
 * @param {Lang} lang
 * @param {ParentNode} [root]
 * @returns {void}
 */
export function applyLanguage(lang, root = globalThis.document?.body ?? null) {
  if (!root) return;

  const target = normalizeLang(lang);
  activeLang = target;
  applying = true;

  try {
    const doc = globalThis.document;
    if (doc?.documentElement) doc.documentElement.lang = target;
    if (doc) {
      if (originalTitle === null) originalTitle = doc.title;
      const nextTitle = translateText(originalTitle, target);
      if (doc.title !== nextTitle) doc.title = nextTitle;
    }

    const walker = doc?.createTreeWalker
      ? doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */)
      : null;

    if (walker) {
      /** @type {Node | null} */
      let node = walker.currentNode;
      while (node) {
        const parentTag = node.parentElement?.tagName ?? "";
        if (!SKIP_TAGS.has(parentTag)) translateTextNode(node, target);
        node = walker.nextNode();
      }
    }

    const elements = /** @type {Element[]} */ (
      root instanceof Element ? [root, ...root.querySelectorAll("*")] : [...root.querySelectorAll("*")]
    );
    for (const element of elements) {
      if (SKIP_TAGS.has(element.tagName)) continue;
      translateAttributes(element, target);
    }
  } finally {
    applying = false;
  }
}

/**
 * Re-applies the active language whenever the DOM changes, so content rendered
 * by the controllers is translated too.
 *
 * @param {ParentNode} [root]
 * @returns {void}
 */
export function observeLanguage(root = globalThis.document?.body ?? null) {
  const doc = globalThis.document;
  if (!doc || !root || observer) return;

  observer = new MutationObserver(() => {
    if (applying) return;
    applyLanguage(activeLang, root);
  });

  observer.observe(root, { childList: true, subtree: true, characterData: true });
}

/**
 * @returns {void}
 */
export function stopObservingLanguage() {
  observer?.disconnect();
  observer = null;
}

/**
 * Wires a language toggle button and applies the stored language.
 *
 * @param {{
 *   button: HTMLElement | null,
 *   label?: HTMLElement | null,
 *   storage?: Storage,
 *   root?: ParentNode | null,
 *   onChange?: (lang: Lang) => void
 * }} params
 * @returns {{ getLang: () => Lang, setLang: (lang: Lang) => void, teardown: () => void }}
 */
export function initLanguageToggle({
  button,
  label = null,
  storage = safeStorage(),
  root = globalThis.document?.body ?? null,
  onChange
}) {
  let lang = readStoredLang(storage);

  const paint = () => {
    applyLanguage(lang, root ?? undefined);
    if (label) label.textContent = lang.toUpperCase();
    button?.setAttribute("data-lang", lang);
    button?.setAttribute(
      "aria-label",
      lang === "id" ? "Ganti bahasa ke Inggris" : "Switch language to Indonesian"
    );
    button?.setAttribute("aria-pressed", String(lang === "en"));
    onChange?.(lang);
  };

  const handleClick = () => {
    lang = lang === "id" ? "en" : "id";
    storeLang(lang, storage);
    paint();
  };

  paint();
  observeLanguage(root ?? undefined);
  button?.addEventListener("click", handleClick);

  return {
    getLang: () => lang,
    setLang: (next) => {
      lang = normalizeLang(next);
      storeLang(lang, storage);
      paint();
    },
    teardown: () => {
      button?.removeEventListener("click", handleClick);
      stopObservingLanguage();
    }
  };
}
