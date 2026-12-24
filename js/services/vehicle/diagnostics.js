/**
 * Runtime diagnostics for a PostgREST schema-cache mismatch.
 *
 * PGRST205 ("Could not find the table ... in the schema cache") has two very
 * different causes that look identical in the dialog:
 *
 *   1. The cache is stale — the table exists, PostgREST just has not reloaded.
 *   2. The app talks to a different Supabase project than the one where the
 *      table was created.
 *
 * Asking PostgREST for its own OpenAPI document tells them apart: it lists the
 * tables the API actually exposes, and the project ref shows which project the
 * browser is connected to.
 *
 * @module services/vehicle/diagnostics
 */

/**
 * Extracts the project ref from a Supabase URL (`https://<ref>.supabase.co`).
 *
 * @param {string} url
 * @returns {string}
 */
export function projectRefFromUrl(url) {
  try {
    const host = new URL(url).hostname;
    const [ref] = host.split(".");
    return ref || "";
  } catch {
    return "";
  }
}

/**
 * @param {any} supabase
 * @returns {{ url: string, key: string }}
 */
function resolveCredentials(supabase) {
  const url = String(
    supabase?.supabaseUrl || supabase?.restUrl || supabase?.url || ""
  ).replace(/\/+$/, "");
  const key = String(supabase?.supabaseKey || supabase?.key || "");
  return { url, key };
}

/**
 * Reads the tables PostgREST currently exposes.
 *
 * @param {any} supabase
 * @param {{ fetchImpl?: (url: string, init?: any) => Promise<any> }} [options]
 * @returns {Promise<{
 *   ok: boolean,
 *   projectRef: string,
 *   exposedTables: string[],
 *   error?: string
 * }>}
 */
export async function inspectExposedTables(supabase, options = {}) {
  const doFetch = options.fetchImpl || fetch;
  const { url, key } = resolveCredentials(supabase);
  const projectRef = projectRefFromUrl(url);

  if (!url || !key) {
    return { ok: false, projectRef, exposedTables: [], error: "kredensial tidak tersedia" };
  }

  try {
    const res = await doFetch(`${url}/rest/v1/`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: "application/openapi+json"
      }
    });
    if (!res.ok) {
      return {
        ok: false,
        projectRef,
        exposedTables: [],
        error: `HTTP ${res.status}`
      };
    }

    const spec = await res.json();
    const exposedTables = Object.keys(spec?.paths || {})
      .map((path) => path.replace(/^\//, "").split("/")[0])
      .filter(Boolean);

    return { ok: true, projectRef, exposedTables: [...new Set(exposedTables)] };
  } catch (error) {
    return {
      ok: false,
      projectRef,
      exposedTables: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

/**
 * Builds a one-line Indonesian explanation of a schema-cache mismatch, or an
 * empty string when the table is actually exposed (nothing to explain).
 *
 * @param {{ ok: boolean, projectRef: string, exposedTables: string[], error?: string }} info
 * @param {string} [table]
 * @returns {string}
 */
export function describeSchemaCacheMismatch(info, table = "trips") {
  if (!info.ok) {
    return `Diagnostik gagal (${info.error || "tidak diketahui"}).`;
  }
  if (info.exposedTables.includes(table)) return "";

  const ref = info.projectRef ? `proyek ${info.projectRef}` : "proyek ini";
  return (
    `PostgREST di ${ref} tidak mengekspos tabel "${table}" ` +
    `(total ${info.exposedTables.length} tabel terlihat). ` +
    `Pastikan SQL Editor dan aplikasi memakai proyek Supabase yang sama, ` +
    `lalu jalankan: NOTIFY pgrst, 'reload schema';`
  );
}
