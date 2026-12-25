import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAuthError } from "../js/services/auth-errors.js";

test("maps the 400 invalid_credentials response from the token endpoint", () => {
  // Shape returned by POST /auth/v1/token?grant_type=password
  const error = Object.assign(new Error("Invalid login credentials"), {
    code: "invalid_credentials",
    status: 400
  });
  assert.equal(normalizeAuthError(error, "Gagal masuk.").message, "Email atau kata sandi tidak sesuai.");
});

test("prefers error.code over a reworded English message", () => {
  const error = Object.assign(new Error("Something else entirely"), { code: "email_not_confirmed" });
  assert.match(normalizeAuthError(error, "Gagal masuk.").message, /belum dikonfirmasi/);
});

test("falls back to message matching when no code is present", () => {
  assert.equal(
    normalizeAuthError({ message: "Invalid login credentials" }, "Gagal masuk.").message,
    "Email atau kata sandi tidak sesuai."
  );
  assert.equal(
    normalizeAuthError({ message: "Password should be at least 6 characters." }, "x").message,
    "Kata sandi minimal harus terdiri dari 6 karakter."
  );
});

test("reads msg and error_description payloads", () => {
  assert.equal(
    normalizeAuthError({ msg: "Email logins are disabled" }, "x").message,
    "Login dengan email sedang dinonaktifkan pada proyek ini."
  );
  assert.equal(
    normalizeAuthError({ error_description: "Invalid refresh token: Refresh Token Not Found" }, "x")
      .message,
    "Sesi login sudah berakhir. Silakan masuk kembali."
  );
});

test("keeps the raw message, then the fallback, for unmapped errors", () => {
  assert.equal(normalizeAuthError({ code: "validation_failed", message: "Unable to validate email" }, "x").message, "Unable to validate email");
  assert.equal(normalizeAuthError(null, "Gagal masuk ke akun.").message, "Gagal masuk ke akun.");
  assert.equal(normalizeAuthError({}, "Gagal masuk ke akun.").message, "Gagal masuk ke akun.");
});
