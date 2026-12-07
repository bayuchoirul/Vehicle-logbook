import test from "node:test";
import assert from "node:assert/strict";
import {
  clearQueue,
  enqueueLog,
  flushQueue,
  isNetworkError,
  listQueue,
  queueSize,
  subscribeQueue
} from "../js/services/offline-queue.js";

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

    assert.deepEqual(result, { synced: 2, failed: 0, remaining: 0 });
    assert.equal(fuelCalls.length, 1);
    assert.equal(maintCalls.length, 1);
    assert.equal(queueSize(), 0);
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

    assert.deepEqual(result, { synced: 0, failed: 1, remaining: 1 });
    const queue = listQueue();
    assert.equal(queue.length, 1);
    assert.equal(queue[0].attempts, 1);
    assert.match(String(queue[0].lastError), /Gagal menyimpan/);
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
