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
    values = [float(seg["km_per_liter"]) for seg in segments if seg.get("km_per_liter")]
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
    values = [float(seg["km_per_liter"]) for seg in segments if seg.get("km_per_liter")]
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
    for month in sorted(buckets):
        bucket = buckets[month]
        km_per_liter = (
            bucket["distance_km"] / bucket["segment_liters"]
            if bucket["segment_liters"] > 0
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
            }
        )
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


def _build_insights(
    summary: Mapping[str, Any],
    efficiency: Mapping[str, Any],
    trend: Mapping[str, Any],
    vehicle: Mapping[str, Any] | None,
) -> list[dict[str, str]]:
    insights: list[dict[str, str]] = []
    km_per_liter = efficiency.get("km_per_liter")

    if efficiency.get("sample_segments", 0) == 0:
        insights.append(
            {
                "level": LEVEL_INFO,
                "title": "Butuh dua kali full tank",
                "detail": "Konsumsi hanya bisa dihitung setelah ada dua catatan full tank berurutan.",
            }
        )
        return insights

    if km_per_liter is not None:
        if km_per_liter >= THRIFTY_KM_PER_LITER:
            insights.append(
                {
                    "level": LEVEL_GOOD,
                    "title": f"Konsumsi irit ({km_per_liter:.1f} km/L)",
                    "detail": "Efisiensi berada di atas 45 km/L, kondisi mesin dan cara berkendara baik.",
                }
            )
        elif km_per_liter >= POOR_KM_PER_LITER:
            insights.append(
                {
                    "level": LEVEL_INFO,
                    "title": f"Konsumsi wajar ({km_per_liter:.1f} km/L)",
                    "detail": "Masih dalam rentang normal untuk pemakaian harian dalam kota.",
                }
            )
        else:
            insights.append(
                {
                    "level": LEVEL_WARNING,
                    "title": f"Konsumsi boros ({km_per_liter:.1f} km/L)",
                    "detail": "Di bawah 35 km/L. Periksa tekanan angin ban, filter udara, dan busi.",
                }
            )

    direction = trend.get("direction")
    if direction == "declining":
        insights.append(
            {
                "level": LEVEL_WARNING,
                "title": "Efisiensi menurun",
                "detail": f"Tren turun {abs(trend.get('change_pct') or 0):.1f}% dari segmen pertama ke terakhir.",
            }
        )
    elif direction == "improving":
        insights.append(
            {
                "level": LEVEL_GOOD,
                "title": "Efisiensi membaik",
                "detail": f"Tren naik {abs(trend.get('change_pct') or 0):.1f}% dari segmen pertama ke terakhir.",
            }
        )

    partial = summary.get("partial_fills", 0)
    if partial > 0:
        insights.append(
            {
                "level": LEVEL_INFO,
                "title": f"{partial} isi parsial",
                "detail": "Isi parsial tetap dihitung ke segmen berikutnya, tapi full tank memberi angka paling akurat.",
            }
        )

    price_min = summary.get("price_per_liter_min")
    price_max = summary.get("price_per_liter_max")
    if price_min and price_max and price_max > price_min:
        spread = ((price_max - price_min) / price_min) * 100
        if spread >= 10:
            insights.append(
                {
                    "level": LEVEL_INFO,
                    "title": f"Selisih harga {spread:.0f}%",
                    "detail": f"Harga terendah Rp{price_min:,.0f}/L dan tertinggi Rp{price_max:,.0f}/L.".replace(",", "."),
                }
            )

    tank = _to_float((vehicle or {}).get("tank_capacity_liters"))
    if tank > 0 and km_per_liter:
        insights.append(
            {
                "level": LEVEL_INFO,
                "title": f"Jarak satu tangki ~{tank * km_per_liter:.0f} km",
                "detail": f"Perhitungan dari tangki {tank:.1f} L dikali {km_per_liter:.1f} km/L.",
            }
        )

    return insights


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

    total_distance = sum(float(seg["distance_km"]) for seg in segments)
    total_segment_cost = sum(float(seg["cost"]) for seg in segments)
    km_per_liter = efficiency.get("km_per_liter")

    cost_per_km = total_segment_cost / total_distance if total_distance > 0 else None
    cost_per_100km = cost_per_km * 100 if cost_per_km is not None else None

    months_with_data = len([row for row in monthly if row["cost"] > 0])
    avg_monthly_cost = (
        sum(row["cost"] for row in monthly) / months_with_data if months_with_data else None
    )
    avg_monthly_distance = (
        sum(row["distance_km"] for row in monthly) / months_with_data if months_with_data else None
    )

    tank = _to_float((vehicle or {}).get("tank_capacity_liters"))
    estimated_range_km = tank * km_per_liter if tank > 0 and km_per_liter else None

    projection = {
        "tank_capacity_liters": _round(tank, 2) if tank > 0 else None,
        "estimated_range_km": _round(estimated_range_km, 1),
        "avg_monthly_cost": _round(avg_monthly_cost, 2),
        "avg_monthly_distance_km": _round(avg_monthly_distance, 1),
        "avg_monthly_liters": _round(
            avg_monthly_cost / summary["avg_price_per_liter"]
            if avg_monthly_cost and summary.get("avg_price_per_liter")
            else None,
            3,
        ),
        "estimated_yearly_cost": _round(avg_monthly_cost * 12, 2) if avg_monthly_cost else None,
    }

    return {
        "summary": summary,
        "efficiency": efficiency,
        "trend": trend,
        "cost": {
            "total_distance_km": _round(total_distance, 1),
            "total_segment_cost": _round(total_segment_cost, 2),
            "cost_per_km": _round(cost_per_km, 2),
            "cost_per_100km": _round(cost_per_100km, 2),
            "cost_per_month": _round(avg_monthly_cost, 2),
            "cost_per_day": _round(avg_monthly_cost / 30, 2) if avg_monthly_cost else None,
        },
        "segments": segments,
        "monthly": monthly,
        "brands": brands,
        "projection": projection,
        "insights": _build_insights(summary, efficiency, trend, vehicle),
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
