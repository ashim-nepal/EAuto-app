"""Project Atmos module (spec §15) — Intelli EnvironStation on Arduino Uno.

Wire format from the firmware (one JSON object per serial line over USB-COM)::

    {"device_id":"atmos-001","sequence":7,"uptime_ms":16556,"sensor_ok":true,
     "temperature":16.60,"humidity":55.00,"status":"normal",
     "thresholds":{"temperature_warning":30.0,"temperature_critical":35.0,
                   "humidity_warning":70.0,"humidity_critical":80.0}}

This module owns everything Atmos-specific (spec §15): payload field
normalisation (``temperature`` -> ``temperature_c`` etc.), threshold/status
evaluation, and the hourly aggregation keys. The platform core stays generic.
"""

from datetime import datetime, timezone

MODULE_ID = "atmos"
MODULE_VERSION = "1.0"

TELEMETRY_FIELDS = {
    "temperature_c": {"unit": "°C", "label": "Temperature"},
    "relative_humidity_pct": {"unit": "%", "label": "Relative humidity"},
}

CAPABILITIES = [
    "temperature.read",
    "humidity.read",
    "led.green.set",
    "buzzer.set",
    "status.read",
]

DEFAULT_THRESHOLDS = {
    "temperature_warning": 30.0,
    "temperature_critical": 35.0,
    "humidity_warning": 70.0,
    "humidity_critical": 80.0,
}

STATUS_NORMAL = "normal"
STATUS_WARNING = "warning"
STATUS_CRITICAL = "critical"
STATUS_SENSOR_ERROR = "sensor_error"
STATUS_UNKNOWN = "unknown"


def numeric_field(payload: dict, *names: str) -> float | None:
    for name in names:
        value = payload.get(name)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return float(value)
    return None


def merged_thresholds(payload: dict) -> dict:
    merged = dict(DEFAULT_THRESHOLDS)
    raw = payload.get("thresholds")
    if isinstance(raw, dict):
        for key in DEFAULT_THRESHOLDS:
            val = raw.get(key)
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                merged[key] = float(val)
    return merged


def normalize_payload(payload: dict) -> dict:
    """Return a copy enriched with canonical field names (raw fields kept)."""
    enriched = dict(payload)
    temp = numeric_field(payload, "temperature_c", "temperature")
    if temp is not None:
        enriched["temperature_c"] = temp
    humidity = numeric_field(payload, "relative_humidity_pct", "humidity")
    if humidity is not None:
        enriched["relative_humidity_pct"] = humidity
    if "sensor_ok" not in enriched:
        enriched["sensor_ok"] = True
    enriched["thresholds"] = merged_thresholds(payload)
    return enriched


def evaluate_status(payload: dict) -> tuple[str, list[str]]:
    """Effective status from sensor flag + thresholds (firmware status is advisory)."""
    reasons: list[str] = []
    if payload.get("sensor_ok") is False:
        return STATUS_SENSOR_ERROR, ["Sensor fault reported by device (sensor_ok=false)"]
    thresholds = merged_thresholds(payload)
    critical = False
    warning = False
    temp = numeric_field(payload, "temperature_c", "temperature")
    humidity = numeric_field(payload, "relative_humidity_pct", "humidity")
    if temp is not None:
        if temp >= thresholds["temperature_critical"]:
            critical = True
            reasons.append(f"Temperature {temp}°C reached critical threshold {thresholds['temperature_critical']}°C")
        elif temp >= thresholds["temperature_warning"]:
            warning = True
            reasons.append(f"Temperature {temp}°C reached warning threshold {thresholds['temperature_warning']}°C")
    if humidity is not None:
        if humidity >= thresholds["humidity_critical"]:
            critical = True
            reasons.append(f"Humidity {humidity}% reached critical threshold {thresholds['humidity_critical']}%")
        elif humidity >= thresholds["humidity_warning"]:
            warning = True
            reasons.append(f"Humidity {humidity}% reached warning threshold {thresholds['humidity_warning']}%")
    if critical:
        return STATUS_CRITICAL, reasons
    if warning:
        return STATUS_WARNING, reasons
    if temp is None and humidity is None:
        status = payload.get("status")
        return (str(status) if status else STATUS_UNKNOWN), reasons
    return STATUS_NORMAL, reasons


def severity_for_status(status: str) -> str:
    if status in (STATUS_CRITICAL, STATUS_SENSOR_ERROR):
        return "error"
    if status == STATUS_WARNING:
        return "warning"
    return "info"


def hour_start(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)


def hourly_id(device_id: str, start: datetime) -> str:
    return f"{device_id}:{start.astimezone(timezone.utc):%Y%m%dT%H}"
