import test from "node:test";
import assert from "node:assert/strict";

globalThis.document = /** @type {any} */ ({
  querySelector: () => null,
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  createElement: () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {},
    setAttribute() {},
    addEventListener() {}
  }),
  body: { appendChild() {} }
});

const { saveOrQueue } = await import("../js/controllers/dashboard/dialogs/shared.js");
const { clearQueue, flushQueue, listQueue, queueSize } = await import(
  "../js/services/offline-queue.js"
);

function installStorage() {
  const store = new Map();
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  });
}

function setOnline(value) {
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine: value },
    configurable: true,
    writable: true
  });
}

function cleanup() {
  delete globalThis.localStorage;
  delete globalThis.navigator;
}

const fuelPayload = {
  vehicle_id: "v1",
  logged_at: "2026-12-24",
  odometer_km: 13100,
  total_cost: 46500,
  price_per_liter: 15000,
  fuel_brand: "Pertalite",
  station_name: "Pertamina Cinere",
  is_full_tank: true
};

test("offline fuel entry is stored locally instead of failing", async () => {
  installStorage();
  setOnline(false);

  try {
    clearQueue();
    let createCalls = 0;

    const result = await saveOrQueue({
      kind: "fuel",
      payload: fuelPayload,
      create: async () => {
        createCalls += 1;
      },
      loggedAt: "2026-12-24"
    });

    assert.equal(result.queued, true);
    assert.equal(createCalls, 0, "no network call while offline");
    assert.equal(queueSize(), 1);

    const [item] = listQueue();
    assert.equal(item.kind, "fuel");
    assert.equal(item.loggedAt, "2026-12-24");
    assert.equal(item.payload.total_cost, 46500);
    assert.equal(item.payload.station_name, "Pertamina Cinere");
  } finally {
    cleanup();
  }
});

test("a network failure while online also queues the entry", async () => {
  installStorage();
  setOnline(true);

  try {
    clearQueue();

    const result = await saveOrQueue({
      kind: "fuel",
      payload: fuelPayload,
      create: async () => {
        throw new Error("Failed to fetch");
      },
      loggedAt: "2026-12-24"
    });

    assert.equal(result.queued, true);
    assert.equal(queueSize(), 1);
  } finally {
    cleanup();
  }
});

test("a validation error is rethrown and nothing is queued", async () => {
  installStorage();
  setOnline(true);

  try {
    clearQueue();

    await assert.rejects(
      () =>
        saveOrQueue({
          kind: "fuel",
          payload: fuelPayload,
          create: async () => {
            throw new Error("new row violates check constraint");
          },
          loggedAt: "2026-12-24"
        }),
      /check constraint/
    );

    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("online save goes straight to the backend without queueing", async () => {
  installStorage();
  setOnline(true);

  try {
    clearQueue();
    const created = [];

    const result = await saveOrQueue({
      kind: "fuel",
      payload: fuelPayload,
      create: async (payload) => {
        created.push(payload);
      },
      loggedAt: "2026-12-24"
    });

    assert.equal(result.queued, false);
    assert.equal(created.length, 1);
    assert.equal(queueSize(), 0);
  } finally {
    cleanup();
  }
});

test("reconnecting flushes the queued fuel entry exactly once", async () => {
  installStorage();
  setOnline(false);

  try {
    clearQueue();

    await saveOrQueue({
      kind: "fuel",
      payload: fuelPayload,
      create: async () => {},
      loggedAt: "2026-12-24"
    });
    assert.equal(queueSize(), 1);

    // Connection returns.
    setOnline(true);

    const inserted = [];
    const handlers = {
      createFuelLog: async (payload) => {
        inserted.push(payload);
      },
      createMaintenanceLog: async () => {}
    };

    const result = await flushQueue(handlers);

    assert.equal(result.synced, 1);
    assert.equal(result.failed, 0);
    assert.equal(result.remaining, 0);
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].station_name, "Pertamina Cinere");
    assert.equal(queueSize(), 0, "queue is empty after a successful sync");
  } finally {
    cleanup();
  }
});

test("a still-failing entry stays queued with its attempt count", async () => {
  installStorage();
  setOnline(false);

  try {
    clearQueue();

    await saveOrQueue({
      kind: "fuel",
      payload: fuelPayload,
      create: async () => {},
      loggedAt: "2026-12-24"
    });

    setOnline(true);

    const result = await flushQueue({
      createFuelLog: async () => {
        throw new Error("Failed to fetch");
      },
      createMaintenanceLog: async () => {}
    });

    assert.equal(result.synced, 0);
    assert.equal(result.failed, 1);
    assert.equal(result.remaining, 1);

    const [item] = listQueue();
    assert.equal(item.attempts, 1);
    assert.match(String(item.lastError), /Failed to fetch/);
  } finally {
    cleanup();
  }
});
