"""Efficiency score grading and automated Indonesian insight generators."""

from __future__ import annotations

from typing import Any, Mapping, Sequence

from analytics.fuel_core.helpers import (
    LEVEL_GOOD,
    LEVEL_INFO,
    LEVEL_WARNING,
    POOR_KM_PER_LITER,
    THRIFTY_KM_PER_LITER,
    _insight,
    _rupiah,
    _to_float,
)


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
