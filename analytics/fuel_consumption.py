"""Fuel consumption analytics for the Vehicle Logbook.

Pure standard-library module with no third-party dependencies, so the same code
runs inside the Vercel Python runtime, from the command line, and under unit
tests.

The core method is full-to-full: a consumption segment is only measured between
two full-tank fills, because a partial fill cannot tell you how much fuel was
actually burned over a distance.
"""

from __future__ import annotations

import json
import math
import re
import statistics
import sys
from datetime import date, datetime, timezone
from typing import Any, Iterable, Mapping, Sequence

ISO_DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})")

LEVEL_GOOD = "good"
LEVEL_INFO = "info"
LEVEL_WARNING = "warning"
LEVEL_CRITICAL = "critical"

# A matic scooter in normal city use lands around 40-50 km/L. Below this the
# engine is burning noticeably more fuel than expected.
THRIFTY_KM_PER_LITER = 45.0
POOR_KM_PER_LITER = 35.0

MIN_SEGMENTS_FOR_TREND = 3


def _iso_date(value: Any) -> str | None:
    """Extract a YYYY-MM-DD prefix from a timestamp, or None when unparseable."""
    match = ISO_DATE_RE.match(str(value or ""))
    return match.group(0) if match else None


def _to_float(value: Any, default: float = 0.0) -> float:
    """Coerce a value to float, falling back when it is missing or not finite."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return number if math.isfinite(number) else default


def _round(value: float | None, digits: int = 2) -> float | None:
    """Round while preserving None so JSON keeps a meaningful null."""
    if value is None or not math.isfinite(value):
        return None
    return round(value, digits)


def _safe_mean(values: Sequence[float]) -> float | None:
    return statistics.fmean(values) if values else None


def _safe_median(values: Sequence[float]) -> float | None:
    return statistics.median(values) if values else None


def _safe_stdev(values: Sequence[float]) -> float | None:
    return statistics.pstdev(values) if len(values) > 1 else None


def _segment_values(segments: Sequence[Mapping[str, Any]]) -> list[float]:
    """km/L of every usable segment, in chronological order."""
    return [float(seg["km_per_liter"]) for seg in segments if seg.get("km_per_liter")]


def _insight(level: str, title: str, detail: str) -> dict[str, str]:
    """One insight row; keeps the three-key shape in a single place."""
    return {"level": level, "title": title, "detail": detail}


def _rupiah(value: float) -> str:
    """Thousands-separated rupiah without decimals, using Indonesian dots."""
    return f"{value:,.0f}".replace(",", ".")


def _month_key(iso_date: str) -> str:
    return iso_date[:7]


def _month_label(month_key: str) -> str:
    months = (
        "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
        "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
    )
    try:
        year, month = month_key.split("-")
        return f"{months[int(month) - 1]} {year}"
    except (ValueError, IndexError):
        return month_key


def _linear_regression(xs: Sequence[float], ys: Sequence[float]) -> dict[str, float | None]:
    """Least-squares fit plus R² so the trend can be reported with confidence."""
    count = len(xs)
    if count < 2:
        return {"slope": None, "intercept": None, "r_squared": None}

    mean_x = statistics.fmean(xs)
    mean_y = statistics.fmean(ys)
    variance_x = sum((x - mean_x) ** 2 for x in xs)
    if variance_x == 0:
        return {"slope": None, "intercept": None, "r_squared": None}

    covariance = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    slope = covariance / variance_x
    intercept = mean_y - slope * mean_x

    total_variance = sum((y - mean_y) ** 2 for y in ys)
    residual = sum((y - (slope * x + intercept)) ** 2 for x, y in zip(xs, ys))
    r_squared = 1 - (residual / total_variance) if total_variance > 0 else None

    return {"slope": slope, "intercept": intercept, "r_squared": r_squared}


def build_segments(fuel_logs: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Split fuel logs into full-to-full consumption segments.

    Logs are ordered by odometer and then date. A segment closes on a full-tank
    fill and carries every litre logged since the previous full tank, which is
    what makes the km/L figure honest.
    """
    ordered = sorted(
        (log for log in fuel_logs if _iso_date(log.get("logged_at"))),
        key=lambda log: (_to_float(log.get("odometer_km"), -1.0), _iso_date(log.get("logged_at")) or ""),
    )

    segments: list[dict[str, Any]] = []
    previous_full_odometer: float | None = None
    previous_full_date: str | None = None
    accumulated_liters = 0.0
    accumulated_cost = 0.0

    for log in ordered:
        odometer = _to_float(log.get("odometer_km"), -1.0)
        liters = max(0.0, _to_float(log.get("liters")))
        cost = max(0.0, _to_float(log.get("total_cost")))
        logged_at = _iso_date(log.get("logged_at"))
        if odometer < 0 or logged_at is None:
            continue

        if not log.get("is_full_tank"):
            if previous_full_odometer is not None:
                accumulated_liters += liters
                accumulated_cost += cost
            continue

        if previous_full_odometer is not None:
            distance = odometer - previous_full_odometer
            liters_used = accumulated_liters + liters
            cost_used = accumulated_cost + cost
            if distance > 0 and liters_used > 0:
                segments.append(
                    {
                        "start_date": previous_full_date,
                        "end_date": logged_at,
                        "start_odometer": _round(previous_full_odometer, 1),
                        "end_odometer": _round(odometer, 1),
                        "distance_km": _round(distance, 1),
                        "liters": _round(liters_used, 3),
                        "km_per_liter": _round(distance / liters_used, 3),
                        "liters_per_100km": _round((liters_used / distance) * 100, 3),
                        "cost": _round(cost_used, 2),
                        "cost_per_km": _round(cost_used / distance, 2),
                        "price_per_liter": _round(cost_used / liters_used, 2),
                        "brand": (log.get("fuel_brand") or "").strip() or None,
                        "station_name": (log.get("station_name") or "").strip() or None,
                    }
                )

        previous_full_odometer = odometer
        previous_full_date = logged_at
        accumulated_liters = 0.0
        accumulated_cost = 0.0

    return segments


def _summarize_fills(fuel_logs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    liters = [max(0.0, _to_float(log.get("liters"))) for log in fuel_logs]
    costs = [max(0.0, _to_float(log.get("total_cost"))) for log in fuel_logs]
    prices = [
        _to_float(log.get("price_per_liter"))
        for log in fuel_logs
        if _to_float(log.get("price_per_liter")) > 0
    ]

    total_liters = sum(liters)
    total_cost = sum(costs)
    full_tank_count = sum(1 for log in fuel_logs if log.get("is_full_tank"))

    return {
        "fills": len(fuel_logs),
        "full_tank_fills": full_tank_count,
        "partial_fills": len(fuel_logs) - full_tank_count,
        "total_liters": _round(total_liters, 3),
        "total_cost": _round(total_cost, 2),
        "avg_liters_per_fill": _round(_safe_mean([v for v in liters if v > 0]), 3),
        "avg_cost_per_fill": _round(_safe_mean([v for v in costs if v > 0]), 2),
        "avg_price_per_liter": _round(total_cost / total_liters, 2) if total_liters > 0 else None,
        "price_per_liter_min": _round(min(prices), 2) if prices else None,
        "price_per_liter_max": _round(max(prices), 2) if prices else None,
    }


def _summarize_efficiency(segments: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    values = _segment_values(segments)
    if not values:
        return {
            "sample_segments": 0,
            "km_per_liter": None,
            "km_per_liter_last": None,
            "km_per_liter_best": None,
            "km_per_liter_worst": None,
            "km_per_liter_median": None,
            "km_per_liter_stdev": None,
            "liters_per_100km": None,
            "confidence": "none",
        }

    total_distance = sum(float(seg["distance_km"]) for seg in segments)
    total_liters = sum(float(seg["liters"]) for seg in segments)
    weighted = total_distance / total_liters if total_liters > 0 else None

    if len(values) >= 5:
        confidence = "high"
    elif len(values) >= MIN_SEGMENTS_FOR_TREND:
        confidence = "medium"
    else:
        confidence = "low"

    return {
        "sample_segments": len(values),
        "km_per_liter": _round(weighted, 3),
        "km_per_liter_last": _round(values[-1], 3),
        "km_per_liter_best": _round(max(values), 3),
        "km_per_liter_worst": _round(min(values), 3),
        "km_per_liter_median": _round(_safe_median(values), 3),
        "km_per_liter_stdev": _round(_safe_stdev(values), 3),
        "liters_per_100km": _round(100 / weighted, 3) if weighted else None,
        "confidence": confidence,
    }


def _summarize_trend(segments: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    values = _segment_values(segments)
    if len(values) < MIN_SEGMENTS_FOR_TREND:
        return {
            "direction": "insufficient-data",
            "slope_per_segment": None,
            "change_pct": None,
            "r_squared": None,
            "sample_segments": len(values),
        }

    fit = _linear_regression(list(range(len(values))), values)
    slope = fit["slope"]
    first, last = values[0], values[-1]
    change_pct = ((last - first) / first) * 100 if first > 0 else None

    if slope is None:
        direction = "stable"
    elif slope > 0.25:
        direction = "improving"
    elif slope < -0.25:
        direction = "declining"
    else:
        direction = "stable"

    return {
        "direction": direction,
        "slope_per_segment": _round(slope, 4),
        "change_pct": _round(change_pct, 2),
        "r_squared": _round(fit["r_squared"], 3),
        "sample_segments": len(values),
    }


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


def _percentile(values: Sequence[float], fraction: float) -> float | None:
    """Linear-interpolated percentile, so small samples still give a usable band."""
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    position = (len(ordered) - 1) * max(0.0, min(1.0, fraction))
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return ordered[int(position)]
    weight = position - lower
    return ordered[lower] * (1 - weight) + ordered[upper] * weight


DISTRIBUTION_EDGES = (30.0, 35.0, 40.0, 45.0, 50.0)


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


WEEKDAY_LABELS = ("Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min")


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


def _score_efficiency(
    efficiency: Mapping[str, Any],
    trend: Mapping[str, Any],
    consistency: Mapping[str, Any],
) -> dict[str, Any]:
    """Blends efficiency, consistency and trend into one 0-100 score and grade."""
    km_per_liter = efficiency.get("km_per_liter")
    if not km_per_liter:
        return {"score": None, "grade": None, "components": {}}

    efficiency_component = max(0.0, min(100.0, ((float(km_per_liter) - 25.0) / 25.0) * 100))

    cv = consistency.get("coefficient_of_variation")
    consistency_component = (
        max(0.0, min(100.0, 100 - (float(cv) * 400))) if cv is not None else 60.0
    )

    direction = trend.get("direction")
    trend_component = {
        "improving": 100.0,
        "stable": 70.0,
        "declining": 40.0,
    }.get(direction, 60.0)

    score = round(
        efficiency_component * 0.5 + consistency_component * 0.3 + trend_component * 0.2
    )

    if score >= 85:
        grade = "A"
    elif score >= 70:
        grade = "B"
    elif score >= 55:
        grade = "C"
    elif score >= 40:
        grade = "D"
    else:
        grade = "E"

    return {
        "score": score,
        "grade": grade,
        "components": {
            "efficiency": round(efficiency_component),
            "consistency": round(consistency_component),
            "trend": round(trend_component),
        },
    }


def _insight_efficiency(km_per_liter: float | None) -> list[dict[str, str]]:
    """Grades the weighted average against the thrifty/poor thresholds."""
    if km_per_liter is None:
        return []
    if km_per_liter >= THRIFTY_KM_PER_LITER:
        return [
            _insight(
                LEVEL_GOOD,
                f"Konsumsi irit ({km_per_liter:.1f} km/L)",
                "Efisiensi berada di atas 45 km/L, kondisi mesin dan cara berkendara baik.",
            )
        ]
    if km_per_liter >= POOR_KM_PER_LITER:
        return [
            _insight(
                LEVEL_INFO,
                f"Konsumsi wajar ({km_per_liter:.1f} km/L)",
                "Masih dalam rentang normal untuk pemakaian harian dalam kota.",
            )
        ]
    return [
        _insight(
            LEVEL_WARNING,
            f"Konsumsi boros ({km_per_liter:.1f} km/L)",
            "Di bawah 35 km/L. Periksa tekanan angin ban, filter udara, dan busi.",
        )
    ]


def _insight_trend(trend: Mapping[str, Any]) -> list[dict[str, str]]:
    direction = trend.get("direction")
    change = abs(trend.get("change_pct") or 0)
    if direction == "declining":
        return [
            _insight(
                LEVEL_WARNING,
                "Efisiensi menurun",
                f"Tren turun {change:.1f}% dari segmen pertama ke terakhir.",
            )
        ]
    if direction == "improving":
        return [
            _insight(
                LEVEL_GOOD,
                "Efisiensi membaik",
                f"Tren naik {change:.1f}% dari segmen pertama ke terakhir.",
            )
        ]
    return []


def _insight_partial_fills(summary: Mapping[str, Any]) -> list[dict[str, str]]:
    partial = summary.get("partial_fills", 0)
    if partial <= 0:
        return []
    return [
        _insight(
            LEVEL_INFO,
            f"{partial} isi parsial",
            "Isi parsial tetap dihitung ke segmen berikutnya, tapi full tank memberi angka paling akurat.",
        )
    ]


def _insight_price_spread(summary: Mapping[str, Any]) -> list[dict[str, str]]:
    price_min = summary.get("price_per_liter_min")
    price_max = summary.get("price_per_liter_max")
    if not (price_min and price_max and price_max > price_min):
        return []
    spread = ((price_max - price_min) / price_min) * 100
    if spread < 10:
        return []
    return [
        _insight(
            LEVEL_INFO,
            f"Selisih harga {spread:.0f}%",
            f"Harga terendah Rp{_rupiah(price_min)}/L dan tertinggi Rp{_rupiah(price_max)}/L.",
        )
    ]


def _insight_tank(
    vehicle: Mapping[str, Any] | None, km_per_liter: float | None
) -> list[dict[str, str]]:
    tank = _to_float((vehicle or {}).get("tank_capacity_liters"))
    if not (tank > 0 and km_per_liter):
        return []
    return [
        _insight(
            LEVEL_INFO,
            f"Jarak satu tangki ~{tank * km_per_liter:.0f} km",
            f"Perhitungan dari tangki {tank:.1f} L dikali {km_per_liter:.1f} km/L.",
        )
    ]


def _insight_anomalies(anomalies: Sequence[Mapping[str, Any]] | None) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for anomaly in list(anomalies or [])[:2]:
        deviation = anomaly.get("deviation_pct")
        if deviation is None:
            continue
        end_date = anomaly.get("end_date")
        value = float(anomaly.get("km_per_liter") or 0)
        if anomaly.get("direction") == "below":
            rows.append(
                _insight(
                    LEVEL_WARNING,
                    f"Segmen boros {abs(deviation):.0f}% di bawah rata-rata",
                    f"Segmen yang berakhir {end_date} hanya {value:.1f} km/L. "
                    "Cek tekanan ban, beban bawaan, atau kemacetan parah.",
                )
            )
        else:
            rows.append(
                _insight(
                    LEVEL_GOOD,
                    f"Segmen irit {deviation:.0f}% di atas rata-rata",
                    f"Segmen yang berakhir {end_date} mencapai {value:.1f} km/L. "
                    "Pola berkendara ini yang perlu dipertahankan.",
                )
            )
    return rows


def _insight_comparison(comparison: Mapping[str, Any] | None) -> list[dict[str, str]]:
    delta = (comparison or {}).get("delta_pct")
    if delta is None or abs(float(delta)) < 5:
        return []
    window = (comparison or {}).get("window") or 0
    if float(delta) < 0:
        return [
            _insight(
                LEVEL_WARNING,
                f"{window} segmen terakhir turun {abs(float(delta)):.1f}%",
                "Dibanding periode sebelumnya, konsumsi BBM sedang memburuk.",
            )
        ]
    return [
        _insight(
            LEVEL_GOOD,
            f"{window} segmen terakhir naik {float(delta):.1f}%",
            "Dibanding periode sebelumnya, konsumsi BBM sedang membaik.",
        )
    ]


def _insight_price_trend(price_trend: Mapping[str, Any] | None) -> list[dict[str, str]]:
    change = (price_trend or {}).get("change_pct")
    if change is None or abs(float(change)) < 5:
        return []
    first = float((price_trend or {}).get("first") or 0)
    last = float((price_trend or {}).get("last") or 0)
    direction = "naik" if float(change) > 0 else "turun"
    return [
        _insight(
            LEVEL_INFO,
            f"Harga BBM {direction} {abs(float(change)):.1f}%",
            f"Dari Rp{_rupiah(first)}/L ke Rp{_rupiah(last)}/L. "
            "Perubahan biaya per km sebagian berasal dari harga, bukan mesin.",
        )
    ]


def _build_insights(
    summary: Mapping[str, Any],
    efficiency: Mapping[str, Any],
    trend: Mapping[str, Any],
    vehicle: Mapping[str, Any] | None,
    anomalies: Sequence[Mapping[str, Any]] | None = None,
    comparison: Mapping[str, Any] | None = None,
    price_trend: Mapping[str, Any] | None = None,
) -> list[dict[str, str]]:
    """Collects every insight in display order."""
    if efficiency.get("sample_segments", 0) == 0:
        return [
            _insight(
                LEVEL_INFO,
                "Butuh dua kali full tank",
                "Konsumsi hanya bisa dihitung setelah ada dua catatan full tank berurutan.",
            )
        ]

    km_per_liter = efficiency.get("km_per_liter")
    return [
        *_insight_efficiency(km_per_liter),
        *_insight_trend(trend),
        *_insight_partial_fills(summary),
        *_insight_price_spread(summary),
        *_insight_tank(vehicle, km_per_liter),
        *_insight_anomalies(anomalies),
        *_insight_comparison(comparison),
        *_insight_price_trend(price_trend),
    ]


def _summarize_cost(
    segments: Sequence[Mapping[str, Any]],
    monthly: Sequence[Mapping[str, Any]],
    summary: Mapping[str, Any],
    vehicle: Mapping[str, Any] | None,
    km_per_liter: float | None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Cost per distance plus the tank/monthly projection derived from it."""
    total_distance = sum(float(seg["distance_km"]) for seg in segments)
    total_segment_cost = sum(float(seg["cost"]) for seg in segments)
    cost_per_km = total_segment_cost / total_distance if total_distance > 0 else None

    months_with_data = len([row for row in monthly if row["cost"] > 0])
    avg_monthly_cost = (
        sum(row["cost"] for row in monthly) / months_with_data if months_with_data else None
    )
    avg_monthly_distance = (
        sum(row["distance_km"] for row in monthly) / months_with_data if months_with_data else None
    )

    tank = _to_float((vehicle or {}).get("tank_capacity_liters"))
    price = summary.get("avg_price_per_liter")
    yearly_cost = avg_monthly_cost * 12 if avg_monthly_cost else None

    cost = {
        "total_distance_km": _round(total_distance, 1),
        "total_segment_cost": _round(total_segment_cost, 2),
        "cost_per_km": _round(cost_per_km, 2),
        "cost_per_100km": _round(cost_per_km * 100, 2) if cost_per_km is not None else None,
        "cost_per_month": _round(avg_monthly_cost, 2),
        "cost_per_day": _round(avg_monthly_cost / 30, 2) if avg_monthly_cost else None,
    }

    projection = {
        "tank_capacity_liters": _round(tank, 2) if tank > 0 else None,
        "estimated_range_km": _round(tank * km_per_liter, 1) if tank > 0 and km_per_liter else None,
        "avg_monthly_cost": _round(avg_monthly_cost, 2),
        "avg_monthly_distance_km": _round(avg_monthly_distance, 1),
        "avg_monthly_liters": _round(avg_monthly_cost / price, 3)
        if avg_monthly_cost and price
        else None,
        "estimated_yearly_cost": _round(yearly_cost, 2),
        "estimated_yearly_liters": _round(yearly_cost / price, 3) if yearly_cost and price else None,
        "days_per_tank": _round(tank / (avg_monthly_distance / 30), 1)
        if tank > 0 and avg_monthly_distance
        else None,
        "cost_per_day": _round(avg_monthly_cost / 30, 2) if avg_monthly_cost else None,
    }

    return cost, projection


def analyze_fuel_consumption(
    fuel_logs: Sequence[Mapping[str, Any]] | None = None,
    vehicle: Mapping[str, Any] | None = None,
    today: str | None = None,
) -> dict[str, Any]:
    """Build the full fuel consumption report for one vehicle.

    Args:
        fuel_logs: Rows from ``fuel_logs``; order does not matter.
        vehicle: Optional vehicle row, used for tank capacity projections.
        today: ISO date used for projections; defaults to the current UTC date.

    Returns:
        A JSON-serialisable dict with summary, efficiency, trend, segments,
        monthly rows, brand breakdown, projection, insights and meta.
    """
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
