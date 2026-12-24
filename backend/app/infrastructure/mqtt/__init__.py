"""MQTT publishing/subscription lives in worker/ for the first release.

The API keeps commands `pending` until a broker/worker is connected
(MQTT_ENABLED=false by default) — see docs/device-protocol.md.
"""
