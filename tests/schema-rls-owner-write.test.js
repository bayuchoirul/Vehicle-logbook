import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const schema = readFileSync(new URL("../database/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(
  new URL("../database/fix-rls-owner-write.sql", import.meta.url),
  "utf8"
);

const TABLES = ["vehicles", "fuel_logs", "maintenance_logs", "trips"];

/** The single idempotent DO block that owns every *_own policy in schema.sql. */
function ownerPolicyBlock() {
  const marker = schema.indexOf("FOREACH tbl IN ARRAY");
  assert.ok(marker > -1, "schema.sql has no owner-policy loop");
  const start = schema.lastIndexOf("DO $$", marker);
  const end = schema.indexOf("END $$;", marker);
  assert.ok(start > -1 && end > marker, "owner-policy DO block is malformed");
  return schema.slice(start, end);
}

test("schema.sql creates owner policies from one loop over every data table", () => {
  const block = ownerPolicyBlock();
  assert.match(block, /FOREACH tbl IN ARRAY ARRAY\[/);
  for (const table of TABLES) {
    assert.match(block, new RegExp(`'${table}'`), `loop is missing ${table}`);
  }
});

test("the loop covers insert, update and delete for the row owner", () => {
  const block = ownerPolicyBlock();
  for (const action of ["insert", "update", "delete"]) {
    assert.match(
      block,
      new RegExp(`tbl \\|\\| '_${action}_own'`),
      `loop is missing the ${action} policy`
    );
  }
  assert.match(block, /WITH CHECK \(user_id = auth\.uid\(\)\)/);
  assert.match(block, /USING \(user_id = auth\.uid\(\)\)/);
});

test("the loop drops each policy before creating it, so it is idempotent", () => {
  const block = ownerPolicyBlock();
  for (const action of ["insert", "update", "delete"]) {
    assert.match(
      block,
      new RegExp(`DROP POLICY IF EXISTS %I ON public\\.%I', tbl \\|\\| '_${action}_own'`)
    );
  }
});

test("owner policies are scoped to the authenticated role", () => {
  const block = ownerPolicyBlock();
  assert.match(block, /FOR INSERT TO authenticated/);
  assert.match(block, /FOR UPDATE TO authenticated/);
  assert.match(block, /FOR DELETE TO authenticated/);
});

test("no table keeps a hand-written owner policy outside the loop", () => {
  for (const table of TABLES) {
    for (const action of ["insert", "update", "delete"]) {
      assert.doesNotMatch(
        schema,
        new RegExp(`CREATE POLICY "${table}_${action}_own" ON public\\.${table}`),
        `${table}_${action}_own should come from the loop, not a literal statement`
      );
    }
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

test("the standalone migration still writes literal policies for every table", () => {
  for (const table of TABLES) {
    for (const action of ["insert", "update", "delete"]) {
      const pattern = new RegExp(
        `CREATE POLICY "${table}_${action}_own" ON public\\.${table}[\\s\\S]{0,160}?user_id = auth\\.uid\\(\\)`
      );
      assert.match(migration, pattern, `migration is missing ${table}_${action}_own`);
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
