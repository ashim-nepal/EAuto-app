"""Project Atmos module (spec §15).

Foundation release: module metadata only. Atmos-specific schemas, thresholds,
Arduino gateway integration and dashboard widgets are added after Gate E
passes (spec §23) — do not add project conditionals to the platform core.
"""

MODULE_ID = "atmos"
MODULE_VERSION = "1.0"

TELEMETRY_FIELDS = {
    "temperature_c": {"unit": "°C", "label": "Temperature"},
    "relative_humidity_pct": {"unit": "%", "label": "Relative humidity"},
}

CAPABILITIES = ["temperature.read", "humidity.read", "led.green.set", "buzzer.set"]
