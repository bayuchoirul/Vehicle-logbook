"""Full-to-full segment builder and core efficiency/trend/cost summaries."""

from __future__ import annotations

from typing import Any, Iterable, Mapping, Sequence

from analytics.fuel_core.helpers import (
    MIN_SEGMENTS_FOR_TREND,
    _iso_date,
    _linear_regression,
    _round,
    _safe_mean,
    _safe_median,
    _safe_stdev,
    _segment_values,
    _to_float,
)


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
