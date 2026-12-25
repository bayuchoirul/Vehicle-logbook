import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const schema = readFileSync(new URL("../database/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(
  new URL("../database/fix-rls-owner-write.sql", import.meta.url),
  "utf8"
);

const TABLES = ["vehicles", "fuel_logs", "maintenance_logs", "trips"];

for (const table of TABLES) {
  test(`${table} lets the row owner insert, update and delete`, () => {
    for (const action of ["insert", "update", "delete"]) {
      const pattern = new RegExp(
        `CREATE POLICY "${table}_${action}_own" ON public\\.${table}[\\s\\S]{0,160}?user_id = auth\\.uid\\(\\)`
      );
      assert.match(schema, pattern, `schema.sql is missing ${table}_${action}_own`);
      assert.match(migration, pattern, `migration is missing ${table}_${action}_own`);
    }
  });
}

test("owner policies are scoped to the authenticated role", () => {
  for (const table of TABLES) {
    const pattern = new RegExp(
      `CREATE POLICY "${table}_insert_own" ON public\\.${table}\\s+FOR INSERT TO authenticated`
    );
    assert.match(schema, pattern);
    assert.match(migration, pattern);
  }
});

test("the admin write policy is kept so admins still work across users", () => {
  for (const table of TABLES) {
    assert.match(
      schema,
      new RegExp(`CREATE POLICY "${table}_admin_write_policy" ON public\\.${table}`)
    );
  }
});

test("the migration is idempotent and reloads the PostgREST cache", () => {
  for (const table of TABLES) {
    for (const action of ["insert", "update", "delete"]) {
      assert.match(
        migration,
        new RegExp(`DROP POLICY IF EXISTS "${table}_${action}_own" ON public\\.${table};`)
      );
    }
  }
  assert.match(migration, /NOTIFY pgrst, 'reload schema';/);
});

test("the trips-only fix is idempotent and verifies itself", () => {
  const tripsFix = readFileSync(
    new URL("../database/fix-trips-rls.sql", import.meta.url),
    "utf8"
  );
  for (const action of ["insert", "update", "delete"]) {
    assert.match(
      tripsFix,
      new RegExp(`DROP POLICY IF EXISTS "trips_${action}_own" ON public\\.trips;`)
    );
    assert.match(
      tripsFix,
      new RegExp(`CREATE POLICY "trips_${action}_own" ON public\\.trips`)
    );
  }
  assert.match(tripsFix, /NOTIFY pgrst, 'reload schema';/);
  assert.match(tripsFix, /FROM pg_policies/);
});
