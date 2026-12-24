/**
 * Runtime diagnostics for a PostgREST schema-cache mismatch.
 *
 * PGRST205 ("Could not find the table ... in the schema cache") has three
 * causes that look identical in the dialog:
 *
 *   1. The cache is stale — the table exists, PostgREST has not reloaded.
 *   2. The app talks to a different Supabase project than the one where the
 *      table was created.
 *   3. The request is not authenticated, so PostgREST hides the table.
 *
 * The first implementation asked for PostgREST's OpenAPI document, which
 * answered `HTTP 401` and told us nothing. This version probes the table
 * itself with `select=id&limit=0` using the signed-in session token, so the
 * HTTP status maps directly onto one of the three causes above.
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
  )
    .replace(/\/+$/, "")
    .replace(/\/rest\/v1$/, "");
  const key = String(supabase?.supabaseKey || supabase?.key || "");
  return { url, key };
}

/**
 * @typedef {Object} TableProbe
 * @property {"exposed" | "missing" | "unauthorized" | "unknown"} status
 * @property {number} httpStatus
 * @property {string} projectRef
 * @property {string} [code]
 * @property {string} [error]
 */

/**
 * Probes one table with a zero-row select. The HTTP status is the signal:
 * 200/206 means PostgREST knows the table, 404 with PGRST205 means the cache is
 * stale, 401/403 means the request was not authenticated.
 *
 * @param {any} supabase
 * @param {string} table
 * @param {{ fetchImpl?: (url: string, init?: any) => Promise<any>, accessToken?: string }} [options]
 * @returns {Promise<TableProbe>}
 */
export async function probeTableExposure(supabase, table, options = {}) {
  const doFetch = options.fetchImpl || fetch;
  const { url, key } = resolveCredentials(supabase);
  const projectRef = projectRefFromUrl(url);
  const token = String(options.accessToken || key || "").trim();

  if (!url || !token) {
    return {
      status: "unknown",
      httpStatus: 0,
      projectRef,
      error: "kredensial tidak tersedia"
    };
  }

  try {
    const res = await doFetch(`${url}/rest/v1/${table}?select=id&limit=0`, {
      headers: {
        apikey: key || token,
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      }
    });

    if (res.ok) {
      return { status: "exposed", httpStatus: res.status, projectRef };
    }

    let code = "";
    try {
      const body = await res.json();
      code = String(body?.code || "");
    } catch {
      // Body is not JSON; the status alone is enough.
    }

    if (res.status === 401 || res.status === 403) {
      return { status: "unauthorized", httpStatus: res.status, projectRef, code };
    }

    if (code === "PGRST205" || res.status === 404) {
      return { status: "missing", httpStatus: res.status, projectRef, code };
    }

    return {
      status: "unknown",
      httpStatus: res.status,
      projectRef,
      code,
      error: `HTTP ${res.status}`
    };
  } catch (error) {
    return {
      status: "unknown",
      httpStatus: 0,
      projectRef,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

/**
 * Builds a one-line Indonesian explanation of a schema-cache mismatch, or an
 * empty string when the table is actually reachable (nothing to explain).
 *
 * @param {TableProbe} probe
 * @param {string} [table]
 * @returns {string}
 */
export function describeSchemaCacheMismatch(probe, table = "trips") {
  if (probe.status === "exposed") return "";

  if (probe.status === "unauthorized") {
    return (
      `PostgREST menolak permintaan (HTTP ${probe.httpStatus}) untuk tabel "${table}". ` +
      `Sesi login kemungkinan kedaluwarsa: keluar lalu masuk ulang, ` +
      `dan pastikan SUPABASE_ANON_KEY di environment sama dengan proyek ${probe.projectRef || "ini"}.`
    );
  }

  if (probe.status === "missing") {
    const ref = probe.projectRef ? `proyek ${probe.projectRef}` : "proyek ini";
    return (
      `PostgREST di ${ref} tidak menemukan tabel "${table}" di schema cache. ` +
      `Jalankan di SQL Editor proyek yang sama: NOTIFY pgrst, 'reload schema';`
    );
  }

  return `Diagnostik tidak dapat disimpulkan (${probe.error || `HTTP ${probe.httpStatus}`}).`;
}
