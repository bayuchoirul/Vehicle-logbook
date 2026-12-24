import { isSchemaCacheError } from "./vehicle/shared.js";

const STORAGE_KEY = "vehicle_logbook_offline_queue_v1";

/**
 * @typedef {Object} QueuedLog
 * @property {string} id
 * @property {"fuel" | "maintenance" | "trip"} kind
 * @property {Record<string, any>} payload
 * @property {string} loggedAt
 * @property {string} queuedAt
 * @property {number} attempts
 * @property {string} [lastError]
 * @property {"schema-cache"} [blockedBy]
 */

/** @type {Set<(queue: QueuedLog[]) => void>} */
const listeners = new Set();

/**
 * @returns {boolean}
 */
export function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * @returns {QueuedLog[]}
 */
export function listQueue() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.kind && item.payload) : [];
  } catch {
    return [];
  }
}

/**
 * @param {QueuedLog[]} queue
 */
function writeQueue(queue) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Mode privat / kuota penuh: antrean tidak persisten, tetapi sesi berjalan tetap jalan.
  }
  for (const listener of listeners) listener(queue);
}

/**
 * @returns {number}
 */
export function queueSize() {
  return listQueue().length;
}

/**
 * @param {(queue: QueuedLog[]) => void} listener
 * @returns {() => void}
 */
export function subscribeQueue(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * @returns {string}
 */
function createId() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID();
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Stores a log locally so it can be synced once the connection returns.
 *
 * @param {{ kind: "fuel" | "maintenance" | "trip", payload: Record<string, any>, loggedAt?: string }} entry
 * @returns {QueuedLog}
 */
export function enqueueLog({ kind, payload, loggedAt }) {
  const queue = listQueue();
  /** @type {QueuedLog} */
  const item = {
    id: createId(),
    kind,
    payload,
    loggedAt: String(loggedAt || payload?.logged_at || "").slice(0, 10),
    queuedAt: new Date().toISOString(),
    attempts: 0
  };

  queue.push(item);
  writeQueue(queue);
  return item;
}

export function clearQueue() {
  writeQueue([]);
}

/**
 * Drops a single queued item, e.g. when the user discards a bad entry.
 *
 * @param {string} id
 * @returns {boolean} true when an item was removed
 */
export function removeQueueItem(id) {
  const queue = listQueue();
  const next = queue.filter((item) => item.id !== id);
  if (next.length === queue.length) return false;
  writeQueue(next);
  return true;
}

/**
 * True when an error came from the network rather than from validation.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
export function isNetworkError(err) {
  if (isOffline()) return true;
  if (!err) return false;

  const message = String(
    /** @type {any} */ (err)?.message || /** @type {any} */ (err)?.error_description || err
  ).toLowerCase();

  return [
    "failed to fetch",
    "fetch failed",
    "networkerror",
    "network error",
    "load failed",
    "err_network",
    "err_internet_disconnected",
    "timeout",
    "timed out",
    "offline"
  ].some((needle) => message.includes(needle));
}

/**
 * Guards against overlapping flushes. The `online` event, the manual button and
 * the startup sync can all fire at once; without this the same queued row would
 * be inserted twice.
 *
 * @type {Promise<{ synced: number, failed: number, remaining: number, blocked: number }> | null}
 */
let flushInFlight = null;

/**
 * Pushes queued logs to Supabase, keeping anything that still fails.
 *
 * @param {{
 *   createFuelLog: (payload: any) => Promise<any>,
 *   createMaintenanceLog: (payload: any) => Promise<any>,
 *   createTrip?: (payload: any) => Promise<any>
 * }} handlers
 * @returns {Promise<{ synced: number, failed: number, remaining: number, blocked: number }>}
 */
export function flushQueue(handlers) {
  if (flushInFlight) return flushInFlight;

  flushInFlight = runFlush(handlers).finally(() => {
    flushInFlight = null;
  });

  return flushInFlight;
}

/**
 * @param {{
 *   createFuelLog: (payload: any) => Promise<any>,
 *   createMaintenanceLog: (payload: any) => Promise<any>,
 *   createTrip?: (payload: any) => Promise<any>
 * }} handlers
 * @returns {Promise<{ synced: number, failed: number, remaining: number, blocked: number }>}
 */
async function runFlush({ createFuelLog, createMaintenanceLog, createTrip }) {
  const queue = listQueue();
  if (!queue.length) return { synced: 0, failed: 0, remaining: 0, blocked: 0 };

  /** @type {QueuedLog[]} */
  const remaining = [];
  let synced = 0;
  let failed = 0;
  let blocked = 0;

  for (const item of queue) {
    try {
      if (item.kind === "fuel") {
        await createFuelLog(item.payload);
      } else if (item.kind === "trip") {
        if (!createTrip) throw new Error("Sinkronisasi perjalanan belum tersedia.");
        await createTrip(item.payload);
      } else {
        await createMaintenanceLog(item.payload);
      }
      synced += 1;
    } catch (err) {
      failed += 1;
      // A stale PostgREST schema cache is not the entry's fault: retrying will
      // never help until the cache is reloaded, so it must not burn attempts or
      // look like a data error. It is flagged instead, and the UI explains the
      // one action that fixes it.
      const blockedByCache = isSchemaCacheError(
        /** @type {any} */ (err)?.cause ?? err
      );
      if (blockedByCache) blocked += 1;
      remaining.push({
        ...item,
        attempts: blockedByCache ? Number(item.attempts || 0) : Number(item.attempts || 0) + 1,
        blockedBy: blockedByCache ? "schema-cache" : undefined,
        lastError: err instanceof Error ? err.message : "Gagal sinkronisasi."
      });
    }
  }

  writeQueue(remaining);
  return { synced, failed, remaining: remaining.length, blocked };
}
