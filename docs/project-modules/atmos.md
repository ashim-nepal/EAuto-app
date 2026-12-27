# Project Atmos — Intelli EnvironStation

First EAuto project module. Foundation release registers the module metadata
only (`backend/app/modules/atmos`): fields `temperature_c`,
`relative_humidity_pct`; capabilities `temperature.read`, `humidity.read`,
`led.green.set`, `buzzer.set`. Demo project id: `project-atmos`.

Atmos-specific thresholds, Arduino gateway wiring (see `device-gateway/`) and
dashboard widgets land after Gate E (spec §23) — no Atmos conditionals in the
platform core.

## Runtime behaviour (TASK-010)

- Firmware wire format (one JSON object per serial line over USB-COM, Arduino
  Uno on COM3 by default): `device_id`, `sequence`, `uptime_ms`, `sensor_ok`,
  `temperature`, `humidity`, `status`, `thresholds`.
- Payloads are normalised on ingest: `temperature` -> `temperature_c`,
  `humidity` -> `relative_humidity_pct`; thresholds default to
  warning 30 °C / critical 35 °C, humidity warning 70 % / critical 80 % and
  can be overridden per payload.
- Effective status is evaluated from `sensor_ok` and thresholds (firmware
  `status` is advisory). Status transitions (`unknown -> normal|warning|
  critical|sensor_error` and back) write exactly one project log
  (`category=atmos.status`, severity info/warning/error) and — for
  warning/critical/sensor_error — one alert. Steady readings are silent.
- Storage policy: raw telemetry rows are averaged into
  `telemetry_hourly` (per device-hour avg/min/max/last/count + sensor error
  count). Raw rows are deleted once their hour has been rolled up and they
  are older than `TELEMETRY_RAW_RETENTION_HOURS` (default 24). Hourly records
  are kept for graphs/exports.
- The worker (`worker/main.py`) runs the rollup loop every
  `WORKER_ROLLUP_INTERVAL_SECONDS` (default 60s); `POST
  /api/v1/projects/{project_id}/telemetry/rollup` triggers it manually.

### Endpoints (project scoped, permission-gated)

- `GET /api/v1/projects/{project_id}/telemetry/latest` (telemetry.view) —
  latest Atmos device state per device (status, sensor_ok, thresholds).
- `GET /api/v1/projects/{project_id}/telemetry/hourly`
  (`from`/`to`/`device_id` optional, telemetry.view) — hourly rollup records.
- `POST /api/v1/projects/{project_id}/telemetry/rollup`
  (`include_current`, `device_id`; telemetry.export) — average completed
  hours + prune aged raw rows.
- `GET /api/v1/projects/{project_id}/telemetry/export` (`format= csv|json`,
  `granularity= hourly|raw`, `device_id`, `from`/`to`; telemetry.export) —
  CSV/JSON downloads. Hourly uses the averaged records; raw uses the
  retained (not yet pruned) rows.
- `GET /api/v1/projects/{project_id}/analytics/summary`
  (telemetry.view) — quick field stats for dashboards.

### Device ingest

`POST /api/v1/devices/{device_id}/telemetry` with `X-Device-Key` (device
API key) or a user bearer with `telemetry.view`. Duplicates are detected
by `message_id`. Gateway: `device-gateway/serial_gateway.py` defaults to
COM3 at **9600 baud** (the Atmos firmware speed; `EAUTO_SERIAL_PORT` /
`EAUTO_SERIAL_BAUD` override), parses newline-delimited JSON (one object or
an array) and posts each reading to the ingest endpoint. Failed uploads are
queued in memory and retried, so readings are not lost while the backend
restarts. Configuration comes from environment variables or
`device-gateway/.env` (gitignored; see `device-gateway/.env.example`);
start it with `device-gateway/run-gateway.ps1`. Only one process may own
COM3: close the Arduino IDE Serial Monitor tab while the gateway runs —
the gateway detects the lock, warns, and recovers automatically.

### UI

- Admin console: Telemetry & Atmos page (nav `/telemetry`) shows latest
  Atmos states, hourly rollups, alerts and CSV/JSON export buttons
  (hourly + raw), plus a manual rollup trigger.
- Mobile: Telemetry screen shows latest Atmos states, hourly rollups,
  sensor-error count, and download buttons (CSV/JSON, hourly + raw) that
  write the export into the app document directory.

### Verification

- `backend/tests/api/test_atmos.py` — normalisation, status-change-only
  logs/alerts, hourly averaging + raw pruning, export permissions, and
  unassigned-user access denial. Full backend suite: 21 passed.
