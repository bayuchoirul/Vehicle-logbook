import test from "node:test";
import assert from "node:assert/strict";
import { isRecoveryUrl } from "../js/utils/dom.js";

test("detects a recovery link in the hash", () => {
  assert.equal(
    isRecoveryUrl("#access_token=abc&expires_in=3600&type=recovery", ""),
    true
  );
});

test("detects a recovery link in the query string", () => {
  assert.equal(isRecoveryUrl("", "?type=recovery&code=abc"), true);
});

test("ignores ordinary pages and consumed hashes", () => {
  assert.equal(isRecoveryUrl("", ""), false);
  assert.equal(isRecoveryUrl("#", ""), false);
  assert.equal(isRecoveryUrl("#type=signup", ""), false);
  assert.equal(isRecoveryUrl(undefined, undefined), false);
});
