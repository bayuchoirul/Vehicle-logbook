import test from "node:test";
import assert from "node:assert/strict";
import {
  describePermissionError,
  isPermissionError,
  toServiceError
} from "../js/services/vehicle/shared.js";

test("detects the Postgres 42501 code", () => {
  assert.equal(isPermissionError({ code: "42501", message: "permission denied for table trips" }), true);
});

test("detects a bare HTTP 403 without a Postgres code", () => {
  assert.equal(isPermissionError({ status: 403, message: "Forbidden" }), true);
  assert.equal(isPermissionError({ statusCode: 403 }), true);
});

test("detects a permission denied message without a code", () => {
  assert.equal(isPermissionError({ message: "permission denied for table trips" }), true);
});

test("ignores unrelated failures", () => {
  assert.equal(isPermissionError({ code: "PGRST205", message: "schema cache" }), false);
  assert.equal(isPermissionError({ status: 401, code: "PGRST301" }), false);
  assert.equal(isPermissionError(null), false);
  assert.equal(isPermissionError({}), false);
});

test("an RLS violation points at the policy migration, not at GRANT", () => {
  const message = describePermissionError(
    { code: "42501", message: 'new row violates row-level security policy for table "trips"' },
    "trips"
  );
  assert.match(message, /policy RLS menolak/);
  assert.match(message, /fix-rls-owner-write\.sql/);
  assert.match(message, /trips_insert_own/);
  assert.doesNotMatch(message, /GRANT SELECT, INSERT, UPDATE, DELETE/);
});

test("an RLS violation names the project so the wrong SQL editor is obvious", () => {
  const message = describePermissionError(
    { code: "42501", message: 'new row violates row-level security policy for table "trips"' },
    "trips",
    "kfwnxkglccrktwgnzzyj"
  );
  assert.match(message, /project kfwnxkglccrktwgnzzyj/);
  assert.match(message, /SQL Editor project kfwnxkglccrktwgnzzyj/);
});

test("no project ref means no project ref is named", () => {
  const message = describePermissionError(
    { code: "42501", message: 'new row violates row-level security policy for table "trips"' },
    "trips"
  );
  assert.doesNotMatch(message, /project [a-z0-9]{20}/);
  assert.doesNotMatch(message, /di project /);
});

test("a missing grant still points at GRANT", () => {
  const message = describePermissionError(
    { code: "42501", message: "permission denied for table trips" },
    "trips"
  );
  assert.match(message, /role database belum diberi hak/);
  assert.match(message, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.trips TO authenticated/);
  assert.doesNotMatch(message, /fix-rls-owner-write\.sql/);
});

test("the message names the table and the SQL to run", () => {
  const message = describePermissionError({ code: "42501", message: "permission denied for table trips" }, "trips");
  assert.match(message, /public\.trips/);
  assert.match(message, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.trips TO authenticated/);
  assert.match(message, /NOTIFY pgrst, 'reload schema'/);
  assert.match(message, /kode 42501/);
});

test("the message works without a code or message", () => {
  const message = describePermissionError({ status: 403 }, "vehicles");
  assert.match(message, /public\.vehicles/);
  assert.doesNotMatch(message, /kode/);
});

test("toServiceError keeps the 42501 hint actionable", () => {
  const error = toServiceError({ code: "42501", message: "permission denied for table trips" });
  assert.match(error.message, /schema\.sql/);
  assert.equal(/** @type {any} */ (error).code, "42501");
});
