"""Breakdowns: monthly, brands, distribution, consistency, anomalies, price, weekday."""

from __future__ import annotations

import statistics
from datetime import datetime
from typing import Any, Mapping, Sequence

from analytics.fuel_core.helpers import (
    LEVEL_INFO,
    LEVEL_WARNING,
    _iso_date,
    _month_key,
    _month_label,
    _percentile,
    _round,
    _segment_values,
    _to_float,
)

DISTRIBUTION_EDGES = (30.0, 35.0, 40.0, 45.0, 50.0)
WEEKDAY_LABELS = ("Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min")


def _summarize_monthly(
    fuel_logs: Sequence[Mapping[str, Any]],
    segments: Sequence[Mapping[str, Any]],
) -> list[dict[str, Any]]:
    buckets: dict[str, dict[str, Any]] = {}

    for log in fuel_logs:
        logged_at = _iso_date(log.get("logged_at"))
        if not logged_at:
            continue
        bucket = buckets.setdefault(
            _month_key(logged_at),
            {"month": _month_key(logged_at), "liters": 0.0, "cost": 0.0, "fills": 0, "distance_km": 0.0, "segment_liters": 0.0},
        )
        bucket["liters"] += max(0.0, _to_float(log.get("liters")))
        bucket["cost"] += max(0.0, _to_float(log.get("total_cost")))
        bucket["fills"] += 1

    for seg in segments:
        end_date = seg.get("end_date")
        if not end_date:
            continue
        bucket = buckets.setdefault(
            _month_key(end_date),
            {"month": _month_key(end_date), "liters": 0.0, "cost": 0.0, "fills": 0, "distance_km": 0.0, "segment_liters": 0.0},
        )
        bucket["distance_km"] += float(seg["distance_km"])
        bucket["segment_liters"] += float(seg["liters"])

    rows = []
    previous_km_per_liter: float | None = None
    for month in sorted(buckets):
        bucket = buckets[month]
        km_per_liter = (
            bucket["distance_km"] / bucket["segment_liters"]
            if bucket["segment_liters"] > 0
            else None
        )
        delta_pct = (
            ((km_per_liter - previous_km_per_liter) / previous_km_per_liter) * 100
            if km_per_liter is not None and previous_km_per_liter
            else None
        )
        rows.append(
            {
                "month": month,
                "label": _month_label(month),
                "liters": _round(bucket["liters"], 3),
                "cost": _round(bucket["cost"], 2),
                "fills": bucket["fills"],
                "distance_km": _round(bucket["distance_km"], 1),
                "km_per_liter": _round(km_per_liter, 3),
                "cost_per_km": _round(
                    bucket["cost"] / bucket["distance_km"] if bucket["distance_km"] > 0 else None,
                    2,
                ),
                "delta_pct": _round(delta_pct, 2),
            }
        )
        if km_per_liter is not None:
            previous_km_per_liter = km_per_liter
    return rows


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


def _summarize_comparison(
    segments: Sequence[Mapping[str, Any]], window: int = 3
) -> dict[str, Any]:
    """Compares the latest window of segments against the window before it."""
    values = _segment_values(segments)
    size = min(window, len(values) // 2)
    if size < 1:
        return {
            "window": 0,
            "recent_km_per_liter": None,
            "previous_km_per_liter": None,
            "delta_pct": None,
            "direction": "insufficient-data",
        }

    recent = values[-size:]
    previous = values[-2 * size : -size]
    recent_mean = statistics.fmean(recent)
    previous_mean = statistics.fmean(previous)
    delta_pct = (
        ((recent_mean - previous_mean) / previous_mean) * 100 if previous_mean > 0 else None
    )

    if delta_pct is None:
        direction = "stable"
    elif delta_pct > 2:
        direction = "improving"
    elif delta_pct < -2:
        direction = "declining"
    else:
        direction = "stable"

    return {
        "window": size,
        "recent_km_per_liter": _round(recent_mean, 3),
        "previous_km_per_liter": _round(previous_mean, 3),
        "delta_pct": _round(delta_pct, 2),
        "direction": direction,
    }


def _summarize_price_trend(fuel_logs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Tracks the price per litre across fills so cost changes are explainable."""
    points: list[dict[str, Any]] = []
    for log in sorted(
        (log for log in fuel_logs if _iso_date(log.get("logged_at"))),
        key=lambda log: _iso_date(log.get("logged_at")) or "",
    ):
        price = _to_float(log.get("price_per_liter"))
        if price <= 0:
            liters = _to_float(log.get("liters"))
            cost = _to_float(log.get("total_cost"))
            price = cost / liters if liters > 0 else 0.0
        if price <= 0:
            continue
        points.append({"date": _iso_date(log.get("logged_at")), "price": _round(price, 2)})

    if not points:
        return {"points": [], "first": None, "last": None, "min": None, "max": None, "change_pct": None}

    prices = [float(point["price"]) for point in points]
    first, last = prices[0], prices[-1]
    change_pct = ((last - first) / first) * 100 if first > 0 else None

    return {
        "points": points,
        "first": _round(first, 2),
        "last": _round(last, 2),
        "min": _round(min(prices), 2),
        "max": _round(max(prices), 2),
        "change_pct": _round(change_pct, 2),
    }


def _summarize_weekday(segments: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Distance-weighted km/L per weekday of the closing fill."""
    buckets: list[dict[str, Any]] = [
        {"weekday": index, "label": label, "distance_km": 0.0, "liters": 0.0, "segments": 0}
        for index, label in enumerate(WEEKDAY_LABELS)
    ]

    for seg in segments:
        end_date = seg.get("end_date")
        if not end_date:
            continue
        try:
            weekday = datetime.strptime(end_date, "%Y-%m-%d").weekday()
        except ValueError:
            continue
        bucket = buckets[weekday]
        bucket["distance_km"] += float(seg.get("distance_km") or 0)
        bucket["liters"] += float(seg.get("liters") or 0)
        bucket["segments"] += 1

    rows = []
    for bucket in buckets:
        rows.append(
            {
                "weekday": bucket["weekday"],
                "label": bucket["label"],
                "segments": bucket["segments"],
                "distance_km": _round(bucket["distance_km"], 1),
                "km_per_liter": _round(
                    bucket["distance_km"] / bucket["liters"] if bucket["liters"] > 0 else None,
                    3,
                ),
            }
        )
    return rows
