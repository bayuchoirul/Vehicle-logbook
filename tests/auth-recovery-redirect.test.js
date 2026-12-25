import test from "node:test";
import assert from "node:assert/strict";
import { resolveRecoveryRedirect } from "../js/utils/dom.js";

const GEARTRACK = "https://geartrack-bike-logbook-chibateam.vercel.app";
const CANONICAL = "https://vehicle-logbook-chibateam.vercel.app";

test("forwards a recovery link from a non-canonical origin to the canonical one", () => {
  assert.equal(
    resolveRecoveryRedirect(GEARTRACK, CANONICAL),
    `${CANONICAL}/login.html#type=recovery`
  );
});

test("stays put when the current origin is already canonical", () => {
  assert.equal(resolveRecoveryRedirect(CANONICAL, CANONICAL), "");
});

test("ignores case and trailing slashes on both origins", () => {
  assert.equal(resolveRecoveryRedirect(`${GEARTRACK}/`, `${CANONICAL}/`), `${CANONICAL}/login.html#type=recovery`);
  assert.equal(
    resolveRecoveryRedirect("https://VEHICLE-LOGBOOK-chibateam.vercel.app", CANONICAL),
    ""
  );
});

test("returns empty when no canonical origin is configured", () => {
  assert.equal(resolveRecoveryRedirect(GEARTRACK, ""), "");
  assert.equal(resolveRecoveryRedirect(GEARTRACK, undefined), "");
});

test("normalises the login path", () => {
  assert.equal(
    resolveRecoveryRedirect(GEARTRACK, CANONICAL, "/login.html"),
    `${CANONICAL}/login.html#type=recovery`
  );
  assert.equal(
    resolveRecoveryRedirect(GEARTRACK, CANONICAL, "login.html"),
    `${CANONICAL}/login.html#type=recovery`
  );
});
