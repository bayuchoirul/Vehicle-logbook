import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateComponentRules,
  filterRulesByVehicleType,
  getFallbackBaselineDate,
  inferMotorType,
  mapRuleToCategoryKey
} from "../js/utils/component-rules.js";

test("inferMotorType resolves explicit type and keyword fallbacks", () => {
  assert.equal(inferMotorType("Honda Supra X 125", null, "bebek"), "bebek");
  assert.equal(inferMotorType("Yamaha Jupiter MX", null, null), "bebek");
  assert.equal(inferMotorType("Honda Vario 110 eSP", null, null), "matic");
  assert.equal(inferMotorType("Custom Motor", null, null), "matic");
});

test("filterRulesByVehicleType filters by vehicle profile or ALL", () => {
  const rules = [
    { id: "r1", vehicle_type: "matic", badge_label: "CVT", category_name: "V-Belt" },
    { id: "r2", vehicle_type: "bebek", badge_label: "DRIVETRAIN", category_name: "Rantai & Gir" },
    { id: "r3", vehicle_type: "all", badge_label: "ENGINE", category_name: "Oli Mesin" }
  ];

  const maticVehicle = { id: "v1", name: "Beat", vehicle_type: "matic" };
  assert.deepEqual(
    filterRulesByVehicleType(rules, maticVehicle, "AUTO").map((r) => r.id),
    ["r1", "r3"]
  );
  assert.deepEqual(
    filterRulesByVehicleType(rules, maticVehicle, "ALL").map((r) => r.id),
    ["r1", "r2", "r3"]
  );
});

test("mapRuleToCategoryKey maps oil and badge labels accurately", () => {
  assert.equal(mapRuleToCategoryKey("ENGINE", "Oli Mesin (Engine Oil)"), "oil_change");
  assert.equal(mapRuleToCategoryKey("CVT", "V-Belt"), "cvt_belt");
  assert.equal(mapRuleToCategoryKey("BRAKES", "Kampas Rem Depan"), "brakes");
  assert.equal(mapRuleToCategoryKey("BODY_CABLE", "Kabel Gas"), "other");
});

test("evaluateComponentRules evaluates both KM and months wear and sorts descending", () => {
  const rules = [
    {
      id: "r-oil",
      vehicle_type: "matic",
      badge_label: "ENGINE",
      category_name: "Oli Mesin (Engine Oil)",
      default_max_km: 2500,
      default_max_months: 3
    },
    {
      id: "r-cvt",
      vehicle_type: "matic",
      badge_label: "CVT",
      category_name: "V-Belt CVT",
      default_max_km: 24000,
      default_max_months: 24
    }
  ];

  const maintenanceLogs = [
    {
      id: "m1",
      vehicle_id: "v1",
      logged_at: "2026-08-01",
      odometer_km: 50000,
      category: "oil_change",
      title: "Ganti Oli Mesin",
      total_cost: 65000
    }
  ];

  const baseDate = getFallbackBaselineDate(
    { id: "v1", name: "Vario", created_at: "2026-01-01" },
    [],
    maintenanceLogs,
    "2026-11-29"
  );
  assert.equal(baseDate, "2026-01-01");

  const evaluated = evaluateComponentRules({
    rules,
    maintenanceLogs,
    runningOdo: 52000,
    initialOdo: 50000,
    fallbackBaseDate: baseDate,
    todayIso: "2026-11-29"
  });

  assert.equal(evaluated.length, 2);
  assert.equal(evaluated[0].rule.id, "r-oil");
  assert.equal(evaluated[0].kmWearPct, 80);
  assert.ok(evaluated[0].timeWearPct > 100);
  assert.equal(evaluated[1].rule.id, "r-cvt");
});
