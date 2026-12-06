"""Tests for the Vercel fuel consumption endpoint contract."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

_MODULE_PATH = ROOT / "api" / "fuel-consumption.py"
_SPEC = importlib.util.spec_from_file_location("fuel_consumption_endpoint", _MODULE_PATH)
assert _SPEC and _SPEC.loader
_ENDPOINT = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_ENDPOINT)

build_response = _ENDPOINT.build_response


def fuel_log(logged_at, odometer_km, liters, cost, full_tank=True):
    return {
        "id": f"f-{logged_at}",
        "vehicle_id": "v1",
        "logged_at": logged_at,
        "odometer_km": odometer_km,
        "liters": liters,
        "total_cost": cost,
        "is_full_tank": full_tank,
    }


class BuildResponseTests(unittest.TestCase):
    def test_valid_payload_returns_report(self):
        status, body = build_response(
            {
                "fuelLogs": [
                    fuel_log("2026-10-01", 1000, 10, 100000),
                    fuel_log("2026-10-10", 1300, 9, 90000),
                ],
                "today": "2026-12-06",
            }
        )

        self.assertEqual(status, 200)
        self.assertEqual(body["meta"]["engine"], "python")
        self.assertAlmostEqual(body["efficiency"]["km_per_liter"], 33.333, places=3)

    def test_missing_payload_is_rejected(self):
        status, body = build_response(None)
        self.assertEqual(status, 400)
        self.assertIn("error", body)

    def test_non_mapping_payload_is_rejected(self):
        status, body = build_response([1, 2, 3])  # type: ignore[arg-type]
        self.assertEqual(status, 400)

    def test_fuel_logs_must_be_a_list(self):
        status, body = build_response({"fuelLogs": {"a": 1}})
        self.assertEqual(status, 400)
        self.assertIn("fuelLogs", body["error"])

    def test_vehicle_must_be_an_object(self):
        status, body = build_response({"fuelLogs": [], "vehicle": "vario"})
        self.assertEqual(status, 400)
        self.assertIn("vehicle", body["error"])

    def test_today_must_be_a_string(self):
        status, body = build_response({"fuelLogs": [], "today": 20261206})
        self.assertEqual(status, 400)
        self.assertIn("today", body["error"])

    def test_empty_logs_still_return_a_report(self):
        status, body = build_response({"fuelLogs": []})
        self.assertEqual(status, 200)
        self.assertEqual(body["summary"]["fills"], 0)


if __name__ == "__main__":
    unittest.main()
