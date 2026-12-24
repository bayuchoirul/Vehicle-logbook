import test from "node:test";
import assert from "node:assert/strict";
import {
  clearQueue,
  removeQueueItem,
  enqueueLog,
  flushQueue,
  isNetworkError,
  listQueue,
  queueSize,
  subscribeQueue
} from "../js/services/offline-queue.js";
import { saveOrQueue } from "../js/controllers/dashboard/dialogs/shared.js";

function installStorage() {
  const store = new Map();
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  });
  return store;
}

function cleanup() {
  delete globalThis.localStorage;
  delete globalThis.navigator;
}

test("enqueueLog stores fuel and maintenance payloads in order", () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({ kind: "fuel", payload: { total_cost: 35000 }, loggedAt: "2026-12-07" });
    enqueueLog({ kind: "maintenance", payload: { title: "Ganti Oli" }, loggedAt: "2026-12-07" });

    const queue = listQueue();
    assert.equal(queue.length, 2);
    assert.equal(queueSize(), 2);
    assert.equal(queue[0].kind, "fuel");
    assert.equal(queue[0].loggedAt, "2026-12-07");
    assert.equal(queue[1].kind, "maintenance");
    assert.ok(queue[0].id);
  } finally {
    cleanup();
  }
});

test("subscribeQueue notifies listeners on enqueue and clear", () => {
  installStorage();

  try {
    clearQueue();
    const sizes = [];
    const unsubscribe = subscribeQueue((queue) => sizes.push(queue.length));

    enqueueLog({ kind: "fuel", payload: { total_cost: 1 }, loggedAt: "2026-12-07" });
    clearQueue();
    unsubscribe();
    enqueueLog({ kind: "fuel", payload: { total_cost: 2 }, loggedAt: "2026-12-07" });

    assert.deepEqual(sizes, [1, 0]);
  } finally {
    cleanup();
  }
});

test("flushQueue syncs every item and empties the queue", async () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({ kind: "fuel", payload: { total_cost: 35000 }, loggedAt: "2026-12-07" });
    enqueueLog({ kind: "maintenance", payload: { title: "Servis" }, loggedAt: "2026-12-07" });

    const fuelCalls = [];
    const maintCalls = [];
    const result = await flushQueue({
      createFuelLog: async (payload) => fuelCalls.push(payload),
      createMaintenanceLog: async (payload) => maintCalls.push(payload)
    });

    assert.deepEqual(result, { synced: 2, failed: 0, remaining: 0, blocked: 0 });
    assert.equal(fuelCalls.length, 1);
    assert.equal(maintCalls.length, 1);
    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("flushQueue syncs queued trips through createTrip", async () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({
      kind: "trip",
      payload: { origin: "Rumah", destination: "Kantor", distance_km: 18.5 },
      loggedAt: "2026-12-07"
    });

    const tripCalls = [];
    const result = await flushQueue({
      createFuelLog: async () => {},
      createMaintenanceLog: async () => {},
      createTrip: async (payload) => tripCalls.push(payload)
    });

    assert.deepEqual(result, { synced: 1, failed: 0, remaining: 0, blocked: 0 });
    assert.equal(tripCalls.length, 1);
    assert.equal(tripCalls[0].origin, "Rumah");
    assert.equal(tripCalls[0].distance_km, 18.5);
    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("flushQueue keeps a trip queued when createTrip is not wired", async () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({
      kind: "trip",
      payload: { origin: "Rumah", destination: "Kantor", distance_km: 18.5 },
      loggedAt: "2026-12-07"
    });

    const result = await flushQueue({
      createFuelLog: async () => {},
      createMaintenanceLog: async () => {}
    });

    assert.equal(result.synced, 0);
    assert.equal(result.failed, 1);
    assert.equal(result.remaining, 1);
  } finally {
    cleanup();
  }
});

test("flushQueue keeps failed items with attempt count and error", async () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({ kind: "fuel", payload: { total_cost: 35000 }, loggedAt: "2026-12-07" });

    const result = await flushQueue({
      createFuelLog: async () => {
        throw new Error("Gagal menyimpan catatan BBM.");
      },
      createMaintenanceLog: async () => {}
    });

    assert.deepEqual(result, { synced: 0, failed: 1, remaining: 1, blocked: 0 });
    const queue = listQueue();
    assert.equal(queue.length, 1);
    assert.equal(queue[0].attempts, 1);
    assert.match(String(queue[0].lastError), /Gagal menyimpan/);
  } finally {
    cleanup();
  }
});

test("removeQueueItem drops only the requested entry", () => {
  installStorage();

  try {
    clearQueue();
    const first = enqueueLog({ kind: "fuel", payload: { total_cost: 1000 }, loggedAt: "2026-12-07" });
    enqueueLog({ kind: "fuel", payload: { total_cost: 2000 }, loggedAt: "2026-12-08" });

    assert.equal(removeQueueItem(first.id), true);
    assert.equal(queueSize(), 1);
    assert.equal(listQueue()[0].payload.total_cost, 2000);

    assert.equal(removeQueueItem("does-not-exist"), false);
    assert.equal(queueSize(), 1);
  } finally {
    cleanup();
  }
});

test("flushQueue never runs twice at the same time", async () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({ kind: "fuel", payload: { total_cost: 1000 }, loggedAt: "2026-12-07" });

    let calls = 0;
    const createFuelLog = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
    };

    const [first, second] = await Promise.all([
      flushQueue({ createFuelLog, createMaintenanceLog: async () => {} }),
      flushQueue({ createFuelLog, createMaintenanceLog: async () => {} })
    ]);

    assert.equal(calls, 1, "the second call must reuse the in-flight flush");
    assert.equal(first.synced, 1);
    assert.equal(second.synced, 1);
    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("flushQueue can run again after the previous flush settles", async () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({ kind: "fuel", payload: { total_cost: 1000 }, loggedAt: "2026-12-07" });

    let calls = 0;
    const createFuelLog = async () => {
      calls += 1;
    };

    await flushQueue({ createFuelLog, createMaintenanceLog: async () => {} });
    enqueueLog({ kind: "fuel", payload: { total_cost: 2000 }, loggedAt: "2026-12-08" });
    await flushQueue({ createFuelLog, createMaintenanceLog: async () => {} });

    assert.equal(calls, 2);
    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("isNetworkError separates connectivity failures from validation errors", () => {
  assert.equal(isNetworkError(new Error("Failed to fetch")), true);
  assert.equal(isNetworkError(new Error("TypeError: Load failed")), true);
  assert.equal(isNetworkError(new Error("Jumlah liter tidak valid.")), false);
  assert.equal(isNetworkError(null), false);

  globalThis.navigator = /** @type {any} */ ({ onLine: false });
  assert.equal(isNetworkError(new Error("apa saja")), true);
  cleanup();
});

/**
 * @param {string} code
 * @param {string} message
 */
function serviceError(code, message) {
  const err = new Error(message);
  /** @type {any} */ (err).code = code;
  /** @type {any} */ (err).cause = { code, message };
  return err;
}

test("saveOrQueue queues a trip when PostgREST reports a stale schema cache", async () => {
  installStorage();

  try {
    clearQueue();
    globalThis.navigator = /** @type {any} */ ({ onLine: true });

    const result = await saveOrQueue({
      kind: "trip",
      payload: { origin: "SPBU Krukut", destination: "Rumah Andara" },
      loggedAt: "2026-12-24",
      create: async () => {
        throw serviceError(
          "PGRST205",
          "Could not find the table 'public.trips' in the schema cache"
        );
      }
    });

    assert.deepEqual(result, { queued: true, reason: "schema-cache" });
    assert.equal(queueSize(), 1);
    assert.equal(listQueue()[0].kind, "trip");
  } finally {
    cleanup();
  }
});

test("saveOrQueue still throws on a permission error", async () => {
  installStorage();

  try {
    clearQueue();
    globalThis.navigator = /** @type {any} */ ({ onLine: true });

    await assert.rejects(
      () =>
        saveOrQueue({
          kind: "trip",
          payload: {},
          loggedAt: "2026-12-24",
          create: async () => {
            throw serviceError("42501", "new row violates row-level security policy");
          }
        }),
      /row-level security/
    );

    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("saveOrQueue reports a plain success without queueing", async () => {
  installStorage();

  try {
    clearQueue();
    globalThis.navigator = /** @type {any} */ ({ onLine: true });

    const result = await saveOrQueue({
      kind: "trip",
      payload: {},
      loggedAt: "2026-12-24",
      create: async () => ({ id: "t1" })
    });

    assert.deepEqual(result, { queued: false });
    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("flushQueue flags a schema-cache failure without burning attempts", async () => {
  installStorage();

  try {
    clearQueue();
    enqueueLog({
      kind: "trip",
      payload: { origin: "SPBU Krukut", destination: "Rumah Andara", distance_km: 94 },
      loggedAt: "2026-12-24"
    });

    const handlers = {
      createFuelLog: async () => {},
      createMaintenanceLog: async () => {},
      createTrip: async () => {
        throw serviceError(
          "PGRST205",
          "Could not find the table 'public.trips' in the schema cache"
        );
      }
    };

    const first = await flushQueue(handlers);
    assert.deepEqual(first, { synced: 0, failed: 1, remaining: 1, blocked: 1 });

    const queued = listQueue()[0];
    assert.equal(queued.blockedBy, "schema-cache");
    assert.equal(queued.attempts, 0, "a stale cache must not count as a failed attempt");

    // A second sync must not inflate the attempt counter either.
    const second = await flushQueue(handlers);
    assert.equal(second.blocked, 1);
    assert.equal(listQueue()[0].attempts, 0);
  } finally {
    cleanup();
  }
});
