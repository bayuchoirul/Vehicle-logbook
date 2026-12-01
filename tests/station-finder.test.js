import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGoogleMapsDirectionsUrl,
  calculateDistanceMeters,
  detectStationBrand,
  formatDistanceID,
  parseOverpassStations,
  summarizeFallbackStations
} from "../js/utils/station-finder.js";

test("calculateDistanceMeters and formatDistanceID format m and km accurately", () => {
  const dist = calculateDistanceMeters(-6.346, 106.784, -6.35, 106.784);
  assert.ok(dist > 400 && dist < 500);
  assert.equal(formatDistanceID(450), "450 m");
  assert.equal(formatDistanceID(1420), "1,4 km");
  assert.equal(formatDistanceID(null), "");
});

test("detectStationBrand identifies Indonesian fuel station operators", () => {
  assert.equal(detectStationBrand("SPBU Pertamina 34.16508 Cinere"), "Pertamina");
  assert.equal(detectStationBrand("Shell Karang Tengah"), "Shell");
  assert.equal(detectStationBrand("BP AKR Cipete"), "BP");
  assert.equal(detectStationBrand("SPBU Vivo Fatmawati"), "Vivo");
  assert.equal(detectStationBrand("Pom Mini Mandiri"), "Lainnya");
});

test("parseOverpassStations sorts by distance, deduplicates close entries, and builds Google Maps links", () => {
  const userCoords = { lat: -6.346, lon: 106.784 };
  const overpassSample = {
    elements: [
      {
        type: "node",
        id: 101,
        lat: -6.358,
        lon: 106.784,
        tags: { name: "Shell Lebak Bulus", brand: "Shell" }
      },
      {
        type: "way",
        id: 202,
        center: { lat: -6.348, lon: 106.784 },
        tags: { name: "SPBU Pertamina Cinere", brand: "Pertamina" }
      },
      {
        type: "node",
        id: 203,
        lat: -6.3482,
        lon: 106.7841,
        tags: { name: "SPBU Pertamina Cinere", brand: "Pertamina" }
      }
    ]
  };

  const stations = parseOverpassStations(overpassSample, userCoords, 5);
  assert.equal(stations.length, 2);
  assert.equal(stations[0].name, "SPBU Pertamina Cinere");
  assert.equal(stations[0].brand, "Pertamina");
  assert.equal(stations[1].name, "Shell Lebak Bulus");
  assert.match(stations[0].mapsUrl, /google\.com\/maps\/dir/);
});

test("summarizeFallbackStations ranks visited stations from local fuel logs", () => {
  const logs = [
    {
      id: "1",
      vehicle_id: "v1",
      logged_at: "2026-10-01",
      odometer_km: 52800,
      liters: 2.2,
      total_cost: 22000,
      fuel_brand: "Pertalite",
      station_name: "SPBU Cinere"
    },
    {
      id: "2",
      vehicle_id: "v1",
      logged_at: "2026-11-10",
      odometer_km: 52900,
      liters: 2.2,
      total_cost: 22000,
      fuel_brand: "Pertalite",
      station_name: "SPBU Jagakarsa"
    },
    {
      id: "3",
      vehicle_id: "v1",
      logged_at: "2026-11-29",
      odometer_km: 53013,
      liters: 2.02,
      total_cost: 20200,
      fuel_brand: "Pertalite",
      station_name: "SPBU Jagakarsa"
    }
  ];

  const fallback = summarizeFallbackStations(logs, 5);
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].name, "SPBU Jagakarsa");
  assert.equal(fallback[0].visitCount, 2);
  assert.equal(fallback[0].distanceLabel, "2x riwayat");
  assert.match(buildGoogleMapsDirectionsUrl({ name: "SPBU Jagakarsa" }), /google\.com\/maps\/search/);
});

// Tambahkan import di bagian atas tests/station-finder.test.js:
import { findNearbyStations } from "../js/services/nearby-station-service.js";

// Tambahkan test ini di bagian bawah tests/station-finder.test.js:
test("findNearbyStations falls back cleanly to local fuelLogs when geolocation is unavailable", async () => {
  const result = await findNearbyStations({
    fuelLogs: [
      {
        id: "f1",
        vehicle_id: "v1",
        logged_at: "2026-12-01",
        odometer_km: 53050,
        liters: 2.1,
        total_cost: 21000,
        fuel_brand: "Pertalite",
        station_name: "SPBU Cinere"
      }
    ]
  });

  assert.equal(result.source, "fallback");
  assert.equal(result.stations.length, 1);
  assert.equal(result.stations[0].name, "SPBU Cinere");
  assert.ok(result.warningMessage.length > 0);
});