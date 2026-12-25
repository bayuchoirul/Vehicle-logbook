import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveAuthRedirect } from "../js/services/auth-redirect.js";

const CANONICAL = "https://vehicle-logbook-chibateam.vercel.app";
const LEGACY = "https://vehicle-logbook-iota.vercel.app";

test("builds the extensionless /login route on the given origin", () => {
  assert.equal(resolveAuthRedirect(CANONICAL), `${CANONICAL}/login`);
  assert.equal(resolveAuthRedirect(LEGACY), `${LEGACY}/login`);
});

test("never emits /login.html, which would add a 308 hop under cleanUrls", () => {
  assert.doesNotMatch(resolveAuthRedirect(CANONICAL), /\.html$/);
});

test("strips trailing slashes so the path is not doubled", () => {
  assert.equal(resolveAuthRedirect(`${CANONICAL}/`), `${CANONICAL}/login`);
  assert.equal(resolveAuthRedirect(`${CANONICAL}///`), `${CANONICAL}/login`);
});

test("falls back to a relative path when no origin is available", () => {
  assert.equal(resolveAuthRedirect(""), "/login");
  assert.equal(resolveAuthRedirect(undefined), "/login");
});

test("auth-service no longer hardcodes /login.html as a redirectTo", () => {
  const source = readFileSync(
    new URL("../js/services/auth-service.js", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(source, /origin\}\/login\.html/);
  assert.match(source, /resolveAuthRedirect\(\)/);
});

test("vercel.json keeps the /login rewrite that this route depends on", () => {
  const config = JSON.parse(
    readFileSync(new URL("../vercel.json", import.meta.url), "utf8")
  );
  assert.equal(config.cleanUrls, true);
  const rewrites = config.rewrites.map((r) => `${r.source} -> ${r.destination}`);
  assert.ok(rewrites.includes("/login -> /login.html"), rewrites.join(", "));
});
