"""Fuel consumption analytics facade & CLI entry point.

Pure standard-library module with no third-party dependencies, so the same code
runs inside the Vercel Python runtime, from the command line, and under unit
tests. Implementation modules live in ``analytics/fuel_core/``.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from typing import Any, Mapping, Sequence

# Ensure direct CLI execution (`python analytics/fuel_consumption.py`) can
# resolve `analytics.fuel_core.*`.
if __package__ in (None, ""):
    _ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if _ROOT not in sys.path:
        sys.path.insert(0, _ROOT)

from analytics.fuel_core.stats import (  # noqa: E402
    DISTRIBUTION_EDGES,
    _summarize_anomalies,
    _summarize_brands,
    _summarize_consistency,
    _summarize_distribution,
)
from analytics.fuel_core.trends import (  # noqa: E402
    WEEKDAY_LABELS,
    _summarize_comparison,
    _summarize_monthly,
    _summarize_price_trend,
    _summarize_weekday,
)
from analytics.fuel_core.helpers import (  # noqa: E402
    ISO_DATE_RE,
    LEVEL_CRITICAL,
    LEVEL_GOOD,
    LEVEL_INFO,
    LEVEL_WARNING,
    MIN_SEGMENTS_FOR_TREND,
    POOR_KM_PER_LITER,
    THRIFTY_KM_PER_LITER,
    _iso_date,
)
from analytics.fuel_core.scoring import _build_insights, _score_efficiency  # noqa: E402
from analytics.fuel_core.segments import (  # noqa: E402
    _summarize_cost,
    _summarize_efficiency,
    _summarize_fills,
    _summarize_trend,
    build_segments,
)

__all__ = [
    "DISTRIBUTION_EDGES",
    "ISO_DATE_RE",
    "LEVEL_CRITICAL",
    "LEVEL_GOOD",
    "LEVEL_INFO",
    "LEVEL_WARNING",
    "MIN_SEGMENTS_FOR_TREND",
    "POOR_KM_PER_LITER",
    "THRIFTY_KM_PER_LITER",
    "WEEKDAY_LABELS",
    "analyze_fuel_consumption",
    "build_segments",
    "main",
]


def analyze_fuel_consumption(
    fuel_logs: Sequence[Mapping[str, Any]] | None = None,
    vehicle: Mapping[str, Any] | None = None,
    today: str | None = None,
) -> dict[str, Any]:
    """Build the full fuel consumption report for one vehicle."""
    logs = [log for log in (fuel_logs or []) if isinstance(log, Mapping)]
    reference = _iso_date(today) or datetime.now(timezone.utc).date().isoformat()

    summary = _summarize_fills(logs)
    segments = build_segments(logs)
    efficiency = _summarize_efficiency(segments)
    trend = _summarize_trend(segments)
    monthly = _summarize_monthly(logs, segments)
    brands = _summarize_brands(segments)
    distribution = _summarize_distribution(segments)
    consistency = _summarize_consistency(segments)
    anomalies = _summarize_anomalies(segments)
    comparison = _summarize_comparison(segments)
    price_trend = _summarize_price_trend(logs)
    weekday = _summarize_weekday(segments)
    score = _score_efficiency(efficiency, trend, consistency)

    cost, projection = _summarize_cost(
        segments, monthly, summary, vehicle, efficiency.get("km_per_liter")
    )

    return {
        "summary": summary,
        "efficiency": efficiency,
        "trend": trend,
        "cost": cost,
        "segments": segments,
        "monthly": monthly,
        "brands": brands,
        "distribution": distribution,
        "consistency": consistency,
        "anomalies": anomalies,
        "comparison": comparison,
        "price_trend": price_trend,
        "weekday": weekday,
        "score": score,
        "projection": projection,
        "insights": _build_insights(
            summary, efficiency, trend, vehicle, anomalies, comparison, price_trend
        ),
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "reference_date": reference,
            "engine": "python",
            "fuel_logs": len(logs),
            "segments": len(segments),
        },
    }


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point: read JSON from a file or stdin and print the report."""
    args = list(argv if argv is not None else sys.argv[1:])
    payload: dict[str, Any] = {}

    if args and args[0] not in {"-", "--stdin"}:
        with open(args[0], "r", encoding="utf-8") as handle:
            payload = json.load(handle)
    elif not sys.stdin.isatty():
        raw = sys.stdin.read().strip()
        payload = json.loads(raw) if raw else {}

    report = analyze_fuel_consumption(
        payload.get("fuelLogs") or payload.get("fuel_logs") or [],
        payload.get("vehicle"),
        payload.get("today"),
    )
    json.dump(report, sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
