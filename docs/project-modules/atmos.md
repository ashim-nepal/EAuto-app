# Project Atmos — Intelli EnvironStation

First EAuto project module. Foundation release registers the module metadata
only (`backend/app/modules/atmos`): fields `temperature_c`,
`relative_humidity_pct`; capabilities `temperature.read`, `humidity.read`,
`led.green.set`, `buzzer.set`. Demo project id: `project-atmos`.

Atmos-specific thresholds, Arduino gateway wiring (see `device-gateway/`) and
dashboard widgets land after Gate E (spec §23) — no Atmos conditionals in the
platform core.
