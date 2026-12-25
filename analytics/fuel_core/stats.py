"""Statistical breakdowns: brands, distribution, consistency, and anomalies."""

from __future__ import annotations

import statistics
from typing import Any, Mapping, Sequence

from analytics.fuel_core.helpers import (
    LEVEL_INFO,
    LEVEL_WARNING,
    _percentile,
    _round,
    _segment_values,
)

DISTRIBUTION_EDGES = (30.0, 35.0, 40.0, 45.0, 50.0)


def _summarize_brands(segments: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[str, dict[str, Any]] = {}

    for seg in segments:
        brand = seg.get("brand") or "Tidak dicatat"
        bucket = buckets.setdefault(
            brand, {"brand": brand, "distance_km": 0.0, "liters": 0.0, "cost": 0.0, "segments": 0}
        )
        bucket["distance_km"] += float(seg["distance_km"])
        bucket["liters"] += float(seg["liters"])
        bucket["cost"] += float(seg["cost"])
        bucket["segments"] += 1

    rows = []
    for brand in buckets:
        bucket = buckets[brand]
        rows.append(
            {
                "brand": brand,
                "segments": bucket["segments"],
                "distance_km": _round(bucket["distance_km"], 1),
                "liters": _round(bucket["liters"], 3),
                "cost": _round(bucket["cost"], 2),
                "km_per_liter": _round(
                    bucket["distance_km"] / bucket["liters"] if bucket["liters"] > 0 else None,
                    3,
                ),
                "price_per_liter": _round(
                    bucket["cost"] / bucket["liters"] if bucket["liters"] > 0 else None, 2
                ),
            }
        )

    rows.sort(key=lambda row: (row["km_per_liter"] is None, -(row["km_per_liter"] or 0)))
    return rows


def _distribution_label(low: float | None, high: float | None) -> str:
    if low is None:
        return f"<{high:.0f}"
    if high is None:
        return f"≥{low:.0f}"
    return f"{low:.0f}–{high:.0f}"


def _summarize_distribution(segments: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Histogram plus percentile band of per-segment km/L."""
    values = _segment_values(segments)
    if not values:
        return {"buckets": [], "percentiles": {}, "sample_segments": 0}

    buckets: list[dict[str, Any]] = []
    edges = (None, *DISTRIBUTION_EDGES, None)
    for index in range(len(edges) - 1):
        low, high = edges[index], edges[index + 1]
        count = 0
        for value in values:
            if low is not None and value < low:
                continue
            if high is not None and value >= high:
                continue
            count += 1
        buckets.append(
            {
                "label": _distribution_label(low, high),
                "low": low,
                "high": high,
                "count": count,
            }
        )

    return {
        "buckets": buckets,
        "percentiles": {
            "p10": _round(_percentile(values, 0.10), 3),
            "p25": _round(_percentile(values, 0.25), 3),
            "p50": _round(_percentile(values, 0.50), 3),
            "p75": _round(_percentile(values, 0.75), 3),
            "p90": _round(_percentile(values, 0.90), 3),
        },
        "sample_segments": len(values),
    }


def _summarize_consistency(segments: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Coefficient of variation tells how predictable consumption is."""
    values = _segment_values(segments)
    if len(values) < 2:
        return {
            "coefficient_of_variation": None,
            "stdev": None,
            "range": None,
            "volatility": "unknown",
            "stable_segments": 0,
        }

    mean = statistics.fmean(values)
    stdev = statistics.pstdev(values)
    cv = stdev / mean if mean > 0 else None

    if cv is None:
        volatility = "unknown"
    elif cv <= 0.05:
        volatility = "very-stable"
    elif cv <= 0.10:
        volatility = "stable"
    elif cv <= 0.20:
        volatility = "moderate"
    else:
        volatility = "volatile"

    return {
        "coefficient_of_variation": _round(cv, 4),
        "stdev": _round(stdev, 3),
        "range": _round(max(values) - min(values), 3),
        "volatility": volatility,
        "stable_segments": len(values),
    }


def _summarize_anomalies(segments: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Flags segments more than 1.5 sigma away from the mean km/L."""
    values = _segment_values(segments)
    if len(values) < 3:
        return []

    mean = statistics.fmean(values)
    stdev = statistics.pstdev(values)
    if stdev <= 0:
        return []

    flagged: list[dict[str, Any]] = []
    for seg in segments:
        value = seg.get("km_per_liter")
        if not value:
            continue
        z_score = (float(value) - mean) / stdev
        if abs(z_score) < 1.5:
            continue
        flagged.append(
            {
                "end_date": seg.get("end_date"),
                "km_per_liter": _round(float(value), 3),
                "deviation_pct": _round(((float(value) - mean) / mean) * 100, 2) if mean else None,
                "z_score": _round(z_score, 2),
                "direction": "above" if z_score > 0 else "below",
                "level": LEVEL_INFO if z_score > 0 else LEVEL_WARNING,
                "brand": seg.get("brand"),
                "distance_km": seg.get("distance_km"),
            }
        )

    flagged.sort(key=lambda item: abs(item["z_score"] or 0), reverse=True)
    return flagged
