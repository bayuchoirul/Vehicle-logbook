"""Vercel Python serverless endpoint for detailed fuel consumption analytics.

GET  /api/fuel-consumption?today=2026-12-06&payload=<urlencoded json>
POST /api/fuel-consumption   body: {"fuelLogs": [...], "vehicle": {...}, "today": "..."}

The heavy lifting lives in ``analytics/fuel_consumption.py`` so the same code is
covered by unit tests and can be run from the command line.
"""

from __future__ import annotations

import json
import os
import sys
from http.server import BaseHTTPRequestHandler
from typing import Any, Mapping
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from analytics.fuel_consumption import analyze_fuel_consumption  # noqa: E402

MAX_BODY_BYTES = 1_000_000


def build_response(payload: Mapping[str, Any] | None) -> tuple[int, dict[str, Any]]:
    """Validate a request payload and return ``(status, body)``.

    Kept free of HTTP plumbing so it can be unit tested directly.
    """
    if payload is None:
        return 400, {"error": "Body JSON tidak valid atau kosong."}

    if not isinstance(payload, Mapping):
        return 400, {"error": "Payload harus berupa objek JSON."}

    fuel_logs = payload.get("fuelLogs", payload.get("fuel_logs", []))
    if not isinstance(fuel_logs, list):
        return 400, {"error": "fuelLogs harus berupa array."}

    vehicle = payload.get("vehicle")
    if vehicle is not None and not isinstance(vehicle, Mapping):
        return 400, {"error": "vehicle harus berupa objek."}

    today = payload.get("today")
    if today is not None and not isinstance(today, str):
        return 400, {"error": "today harus berupa string YYYY-MM-DD."}

    report = analyze_fuel_consumption(fuel_logs, vehicle, today)
    return 200, report


class handler(BaseHTTPRequestHandler):
    """Vercel entry point."""

    def _send(self, status: int, body: Mapping[str, Any]) -> None:
        encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def do_OPTIONS(self) -> None:  # noqa: N802 - required by BaseHTTPRequestHandler
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)

        raw_payload = (query.get("payload") or [""])[0]
        if raw_payload:
            try:
                payload = json.loads(raw_payload)
            except json.JSONDecodeError:
                self._send(400, {"error": "Parameter payload bukan JSON yang valid."})
                return
            status, body = build_response(payload)
            self._send(status, body)
            return

        status, body = build_response(
            {
                "fuelLogs": [],
                "vehicle": None,
                "today": (query.get("today") or [None])[0],
            }
        )
        self._send(status, body)

    def do_POST(self) -> None:  # noqa: N802
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except (TypeError, ValueError):
            length = 0

        if length > MAX_BODY_BYTES:
            self._send(413, {"error": "Payload terlalu besar."})
            return

        raw = self.rfile.read(length) if length > 0 else b""
        if not raw:
            self._send(400, {"error": "Body JSON kosong."})
            return

        try:
            payload = json.loads(raw.decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send(400, {"error": "Body bukan JSON yang valid."})
            return

        status, body = build_response(payload)
        self._send(status, body)

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        """Silence the default stderr access log in serverless runs."""
        return
