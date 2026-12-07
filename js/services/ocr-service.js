const TESSERACT_CDN =
  "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";

/** @type {Promise<any> | null} */
let enginePromise = null;

/**
 * True when the browser can reach the OCR engine.
 *
 * @returns {boolean}
 */
export function isOcrAvailable() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/**
 * Loads Tesseract.js once and reuses the module for later scans.
 *
 * @returns {Promise<any>}
 */
async function loadEngine() {
  if (!enginePromise) {
    enginePromise = import(/* @vite-ignore */ TESSERACT_CDN).catch((err) => {
      enginePromise = null;
      throw new Error(
        `Mesin OCR gagal dimuat. Periksa koneksi internet lalu coba lagi. (${
          err instanceof Error ? err.message : "unknown"
        })`
      );
    });
  }
  return enginePromise;
}

/**
 * Runs OCR on a receipt photo and returns the raw text.
 *
 * @param {File | Blob} file
 * @param {{ onProgress?: (progress: number, status: string) => void, lang?: string }} [options]
 * @returns {Promise<string>}
 */
export async function recognizeReceiptImage(file, { onProgress, lang = "ind+eng" } = {}) {
  if (!file) throw new Error("Pilih foto struk terlebih dahulu.");
  if (!isOcrAvailable()) {
    throw new Error("OCR butuh koneksi internet. Catat manual saat offline.");
  }

  const engine = await loadEngine();
  const recognize = engine.recognize || engine.default?.recognize;
  if (typeof recognize !== "function") {
    throw new Error("Mesin OCR tidak tersedia pada build ini.");
  }

  const result = await recognize(file, lang, {
    logger: (/** @type {any} */ message) => {
      if (!onProgress) return;
      const progress = Number(message?.progress);
      onProgress(
        Number.isFinite(progress) ? Math.round(progress * 100) : 0,
        String(message?.status || "")
      );
    }
  });

  const text = String(result?.data?.text || "").trim();
  if (!text) {
    throw new Error("Teks struk tidak terbaca. Coba foto lebih terang dan tegak lurus.");
  }
  return text;
}
