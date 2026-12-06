"""Unit tests for the fuel consumption analytics engine."""

from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from analytics.fuel_consumption import (  # noqa: E402
    analyze_fuel_consumption,
    build_segments,
)


def fuel_log(logged_at, odometer_km, liters, cost, full_tank=True, brand="Pertalite", **extra):
    row = {
        "id": f"f-{logged_at}-{odometer_km}",
        "vehicle_id": "v1",
        "logged_at": logged_at,
        "odometer_km": odometer_km,
        "liters": liters,
        "total_cost": cost,
        "fuel_brand": brand,
        "is_full_tank": full_tank,
    }
    row.update(extra)
    return row


class BuildSegmentsTests(unittest.TestCase):
    def test_full_to_full_segments_measure_distance_and_liters(self):
        logs = [
            fuel_log("2026-10-01", 1000, 10, 100000),
            fuel_log("2026-10-10", 1300, 9, 90000),
            fuel_log("2026-10-20", 1600, 10, 100000),
        ]

        segments = build_segments(logs)

        self.assertEqual(len(segments), 2)
        self.assertAlmostEqual(segments[0]["distance_km"], 300.0)
        self.assertAlmostEqual(segments[0]["liters"], 9.0)
        self.assertAlmostEqual(segments[0]["km_per_liter"], 33.333, places=3)
        self.assertAlmostEqual(segments[1]["km_per_liter"], 30.0, places=3)

    def test_partial_fills_accumulate_into_the_next_full_tank(self):
        logs = [
            fuel_log("2026-10-01", 1000, 10, 100000),
            fuel_log("2026-10-05", 1150, 4, 40000, full_tank=False),
            fuel_log("2026-10-10", 1300, 5, 50000),
        ]

        segments = build_segments(logs)

        self.assertEqual(len(segments), 1)
        self.assertAlmostEqual(segments[0]["distance_km"], 300.0)
        self.assertAlmostEqual(segments[0]["liters"], 9.0)
        self.assertAlmostEqual(segments[0]["km_per_liter"], 33.333, places=3)

    def test_logs_are_ordered_by_odometer_not_input_order(self):
        logs = [
            fuel_log("2026-10-20", 1600, 10, 100000),
            fuel_log("2026-10-01", 1000, 10, 100000),
            fuel_log("2026-10-10", 1300, 9, 90000),
        ]

        segments = build_segments(logs)

        self.assertEqual(len(segments), 2)
        self.assertEqual(segments[0]["start_odometer"], 1000.0)
        self.assertEqual(segments[1]["end_odometer"], 1600.0)

    def test_single_full_tank_produces_no_segment(self):
        self.assertEqual(build_segments([fuel_log("2026-10-01", 1000, 10, 100000)]), [])

    def test_non_increasing_odometer_is_skipped(self):
        logs = [
            fuel_log("2026-10-01", 1000, 10, 100000),
            fuel_log("2026-10-10", 1000, 9, 90000),
        ]

        self.assertEqual(build_segments(logs), [])


class AnalyzeTests(unittest.TestCase):
    def setUp(self):
        self.logs = [
            fuel_log("2026-10-01", 1000, 10, 100000),
            fuel_log("2026-10-10", 1300, 9, 90000),
            fuel_log("2026-10-20", 1600, 10, 100000),
            fuel_log("2026-11-02", 1900, 8, 80000),
        ]

    def test_summary_totals_and_averages(self):
        report = analyze_fuel_consumption(self.logs, today="2026-12-06")
        summary = report["summary"]

        self.assertEqual(summary["fills"], 4)
        self.assertEqual(summary["full_tank_fills"], 4)
        self.assertEqual(summary["partial_fills"], 0)
        self.assertAlmostEqual(summary["total_liters"], 37.0, places=3)
        self.assertAlmostEqual(summary["total_cost"], 370000.0, places=2)
        self.assertAlmostEqual(summary["avg_price_per_liter"], 10000.0, places=2)
        self.assertAlmostEqual(summary["avg_liters_per_fill"], 9.25, places=3)

    def test_efficiency_uses_distance_weighted_average(self):
        report = analyze_fuel_consumption(self.logs, today="2026-12-06")
        efficiency = report["efficiency"]

        self.assertEqual(efficiency["sample_segments"], 3)
        self.assertAlmostEqual(efficiency["km_per_liter"], 900 / 27, places=3)
        self.assertAlmostEqual(efficiency["km_per_liter_last"], 37.5, places=3)
        self.assertAlmostEqual(efficiency["km_per_liter_best"], 37.5, places=3)
        self.assertAlmostEqual(efficiency["km_per_liter_worst"], 30.0, places=3)
        self.assertAlmostEqual(efficiency["liters_per_100km"], 3.0, places=3)
        self.assertEqual(efficiency["confidence"], "medium")

    def test_cost_per_km_and_per_100km(self):
        report = analyze_fuel_consumption(self.logs, today="2026-12-06")
        cost = report["cost"]

        self.assertAlmostEqual(cost["total_distance_km"], 900.0, places=1)
        self.assertAlmostEqual(cost["total_segment_cost"], 270000.0, places=2)
        self.assertAlmostEqual(cost["cost_per_km"], 300.0, places=2)
        self.assertAlmostEqual(cost["cost_per_100km"], 30000.0, places=2)

    def test_trend_reports_direction_and_fit(self):
        report = analyze_fuel_consumption(self.logs, today="2026-12-06")
        trend = report["trend"]

        self.assertEqual(trend["direction"], "improving")
        self.assertEqual(trend["sample_segments"], 3)
        self.assertIsNotNone(trend["slope_per_segment"])
        self.assertIsNotNone(trend["r_squared"])
        self.assertAlmostEqual(trend["change_pct"], ((37.5 - 33.333) / 33.333) * 100, places=1)

    def test_monthly_rows_group_liters_cost_and_distance(self):
        report = analyze_fuel_consumption(self.logs, today="2026-12-06")
        monthly = {row["month"]: row for row in report["monthly"]}

        self.assertEqual(sorted(monthly), ["2026-10", "2026-11"])
        self.assertAlmostEqual(monthly["2026-10"]["liters"], 29.0, places=3)
        self.assertAlmostEqual(monthly["2026-10"]["cost"], 290000.0, places=2)
        self.assertEqual(monthly["2026-10"]["fills"], 3)
        self.assertAlmostEqual(monthly["2026-10"]["distance_km"], 600.0, places=1)
        self.assertAlmostEqual(monthly["2026-11"]["distance_km"], 300.0, places=1)
        self.assertEqual(monthly["2026-10"]["label"], "Okt 2026")

    def test_brand_breakdown_ranks_by_efficiency(self):
        logs = [
            fuel_log("2026-10-01", 1000, 10, 100000, brand="Pertalite"),
            fuel_log("2026-10-10", 1300, 9, 90000, brand="Pertamax"),
            fuel_log("2026-10-20", 1600, 10, 100000, brand="Pertalite"),
        ]

        report = analyze_fuel_consumption(logs, today="2026-12-06")
        brands = report["brands"]

        self.assertEqual(len(brands), 2)
        self.assertEqual(brands[0]["brand"], "Pertamax")
        self.assertAlmostEqual(brands[0]["km_per_liter"], 33.333, places=3)
        self.assertEqual(brands[1]["brand"], "Pertalite")
        self.assertAlmostEqual(brands[1]["km_per_liter"], 30.0, places=3)

    def test_projection_uses_tank_capacity(self):
        report = analyze_fuel_consumption(
            self.logs, vehicle={"tank_capacity_liters": 5.0}, today="2026-12-06"
        )
        projection = report["projection"]

        self.assertAlmostEqual(projection["tank_capacity_liters"], 5.0, places=2)
        self.assertAlmostEqual(projection["estimated_range_km"], 5.0 * (900 / 27), places=1)
        self.assertIsNotNone(projection["avg_monthly_cost"])
        self.assertIsNotNone(projection["estimated_yearly_cost"])

    def test_insights_flag_poor_consumption(self):
        logs = [
            fuel_log("2026-10-01", 1000, 10, 100000),
            fuel_log("2026-10-10", 1200, 10, 100000),
        ]

        report = analyze_fuel_consumption(logs, today="2026-12-06")
        levels = [item["level"] for item in report["insights"]]

        self.assertIn("warning", levels)
        self.assertTrue(any("boros" in item["title"].lower() for item in report["insights"]))

    def test_insights_ask_for_more_data_without_segments(self):
        report = analyze_fuel_consumption(
            [fuel_log("2026-10-01", 1000, 10, 100000)], today="2026-12-06"
        )

        self.assertEqual(report["efficiency"]["sample_segments"], 0)
        self.assertEqual(report["efficiency"]["confidence"], "none")
        self.assertEqual(report["insights"][0]["level"], "info")
        self.assertIn("full tank", report["insights"][0]["title"].lower())

    def test_empty_input_returns_zeroed_report(self):
        report = analyze_fuel_consumption([], today="2026-12-06")

        self.assertEqual(report["summary"]["fills"], 0)
        self.assertIsNone(report["efficiency"]["km_per_liter"])
        self.assertEqual(report["segments"], [])
        self.assertEqual(report["monthly"], [])
        self.assertEqual(report["meta"]["engine"], "python")

    def test_report_is_json_serialisable(self):
        report = analyze_fuel_consumption(self.logs, today="2026-12-06")
        encoded = json.dumps(report, ensure_ascii=False)
        self.assertIn('"km_per_liter"', encoded)


class CliTests(unittest.TestCase):
    def test_cli_reads_json_file_and_prints_report(self):
        payload = {
            "fuelLogs": [
                fuel_log("2026-10-01", 1000, 10, 100000),
                fuel_log("2026-10-10", 1300, 9, 90000),
            ],
            "today": "2026-12-06",
        }
        script = ROOT / "analytics" / "fuel_consumption.py"
        result = subprocess.run(
            [sys.executable, str(script), "-"],
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            encoding="utf-8",
            cwd=str(ROOT),
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertAlmostEqual(report["efficiency"]["km_per_liter"], 33.333, places=3)


if __name__ == "__main__":
    unittest.main()
