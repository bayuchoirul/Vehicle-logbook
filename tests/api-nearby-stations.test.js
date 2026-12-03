import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/nearby-stations.js";

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

function jsonResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => payload
  };
}

test("nearby-stations handler rejects non-GET methods with 405 and Allow header", async () => {
  const res = createMockRes();
  await handler({ method: "POST", query: { lat: "-6.346", lon: "106.784" } }, res);

  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "GET");
  assert.equal(res.body.error, "Metode tidak diizinkan.");
});

test("nearby-stations handler rejects missing, blank, or out-of-range coordinates", async () => {
  const cases = [
    { query: {} },
    { query: { lat: "", lon: "" } },
    { query: { lat: "95", lon: "106.784" } }
  ];

  for (const item of cases) {
    const res = createMockRes();
    await handler({ method: "GET", query: item.query }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, "Koordinat lat/lon tidak valid.");
  }
});

test("nearby-stations handler returns Overpass elements with cache header and clamps radius", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];

  try {
    globalThis.fetch = /** @type {any} */ (async (url) => {
      requestedUrls.push(String(url));
      return jsonResponse({ elements: [{ type: "node", id: 1, lat: -6.346, lon: 106.784 }] });
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { lat: "-6.346", lon: "106.784", radius: "50000" } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.elements.length, 1);
    assert.equal(res.headers["Cache-Control"], "public, s-maxage=300, stale-while-revalidate=600");
    assert.match(decodeURIComponent(requestedUrls[0]), /around:10000,-6\.346,106\.784/);

    const smallRes = createMockRes();
    await handler({ method: "GET", query: { lat: "-6.346", lon: "106.784", radius: "100" } }, smallRes);

    assert.equal(smallRes.statusCode, 200);
    assert.match(decodeURIComponent(requestedUrls[1]), /around:500,-6\.346,106\.784/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("nearby-stations handler falls back to Nominatim when both Overpass mirrors fail", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = /** @type {any} */ (async (url) => {
      if (String(url).includes("nominatim")) {
        return jsonResponse([
          { osm_id: 42, lat: "-6.35", lon: "106.78", name: "SPBU Cinere", display_name: "SPBU Cinere, Depok" }
        ]);
      }
      return jsonResponse({}, false, 503);
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { lat: "-6.346", lon: "106.784" } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.elements.length, 1);
    assert.equal(res.body.elements[0].tags.name, "SPBU Cinere");
    assert.equal(res.headers["Cache-Control"], "public, s-maxage=300, stale-while-revalidate=600");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("nearby-stations handler returns 502 with empty elements when every upstream fails", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = /** @type {any} */ (async () => {
      throw new Error("network down");
    });

    const res = createMockRes();
    await handler({ method: "GET", query: { lat: "-6.346", lon: "106.784" } }, res);

    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.body.elements, []);
    assert.equal(res.body.error, "Server pencarian SPBU sedang sibuk.");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
