"""Shared constants, coercion helpers, and statistical primitives."""

from __future__ import annotations

import math
import re
import statistics
from typing import Any, Mapping, Sequence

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
