import test from "node:test";
import assert from "node:assert/strict";
import {
  buildReminderNotifications,
  getNotificationPermission,
  notifyDueReminders,
  requestNotificationPermission
} from "../js/services/notification-service.js";

function installBrowser({ permission = "granted" } = {}) {
  const shown = [];
  const store = new Map();

  class FakeNotification {
    static permission = permission;
    static requestPermission = async () => FakeNotification.permission;
    constructor(title, options) {
      shown.push({ title, options });
    }
  }

  globalThis.Notification = /** @type {any} */ (FakeNotification);
  globalThis.window = /** @type {any} */ ({ Notification: FakeNotification });
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  });

  return { shown, FakeNotification, store };
}

function cleanupBrowser() {
  delete globalThis.Notification;
  delete globalThis.window;
  delete globalThis.localStorage;
}

test("buildReminderNotifications collects overdue oil, due service and urgent tax", () => {
  const items = buildReminderNotifications(
    /** @type {any} */ ({
      vehicleName: "Vario 110",
    oilReminder: {
      hasHistory: true,
      shouldNotify: true,
      status: "overdue",
      dueDate: "2027-01-01",
      daysUntilDue: -4
    },
    serviceRows: [
      {
        ruleId: "r1",
        categoryName: "V-Belt CVT",
        status: "due-soon",
        remainingKm: 200,
        nextDueKm: 53200,
        nextDueDate: ""
      },
      {
        ruleId: "r2",
        categoryName: "Kampas Rem",
        status: "scheduled",
        remainingKm: 5000,
        nextDueKm: 58000,
        nextDueDate: ""
      }
    ],
    taxItems: [
      {
        kind: "tax",
        label: "Pajak Tahunan (STNK)",
        dueDate: "2027-03-04",
        daysRemaining: 87,
        overdue: false,
        urgent: true,
        paid: false
      },
      {
        kind: "plate",
        label: "Ganti Plat & STNK 5 Tahunan",
        dueDate: "2031-03-04",
        daysRemaining: 1548,
        overdue: false,
        urgent: false,
        paid: false
      }
    ]
    })
  );

  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((item) => item.id),
    ["oil-2027-01-01", "service-r1-53200", "tax-tax-2027-03-04"]
  );
  assert.equal(items[0].tone, "overdue");
  assert.match(items[0].body, /terlambat 4 hari/);
  assert.match(items[1].body, /sisa 200 km/);
});

test("notifyDueReminders shows each reminder once per day", () => {
  const { shown } = installBrowser();

  try {
    const items = /** @type {any} */ ([
      { id: "oil-1", title: "Oli", body: "x", tone: "overdue" },
      { id: "tax-1", title: "Pajak", body: "y", tone: "due-soon" }
    ]);

    assert.equal(notifyDueReminders(items, { todayIso: "2026-12-07" }), 2);
    assert.equal(notifyDueReminders(items, { todayIso: "2026-12-07" }), 0);
    assert.equal(notifyDueReminders(items, { todayIso: "2026-12-08" }), 2);
    assert.equal(shown.length, 4);
    assert.equal(shown[0].options.tag, "oil-1");
  } finally {
    cleanupBrowser();
  }
});

test("notifyDueReminders stays silent when permission is not granted", () => {
  const { shown } = installBrowser({ permission: "denied" });

  try {
    const count = notifyDueReminders(
      /** @type {any} */ ([{ id: "a", title: "A", body: "b", tone: "info" }]),
      { todayIso: "2026-12-07" }
    );
    assert.equal(count, 0);
    assert.equal(shown.length, 0);
    assert.equal(getNotificationPermission(), "denied");
  } finally {
    cleanupBrowser();
  }
});

test("requestNotificationPermission reports unsupported browsers", async () => {
  cleanupBrowser();
  assert.equal(getNotificationPermission(), "unsupported");
  assert.equal(await requestNotificationPermission(), "unsupported");
});
