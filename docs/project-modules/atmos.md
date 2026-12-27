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
- Storage ladder (each finer tier is deleted once the coarser average is
  kept): ingest keeps 1 raw record per device per 15s
  (`TELEMETRY_KEEP_INTERVAL_SECONDS`, status transitions always kept) ->
  10-minute averages (`telemetry_10min`, raw 15s rows then deleted) ->
  hourly averages (`telemetry_hourly`, 10-min rows then deleted) ->
  6-hour averages (`telemetry_6hourly`, 4 records/day kept long-term,
  hourly rows then deleted). So a past day retains only its four 6-hourly
  records; the current day keeps hourly records until each 6-hour block
  completes. All tiers carry avg/min/max/last/count + sensor error count.
- The worker (`worker/main.py`) runs the rollup ladder every
  `WORKER_ROLLUP_INTERVAL_SECONDS` (default 60s); `POST
  /api/v1/projects/{project_id}/telemetry/rollup` triggers it manually.

### Endpoints (project scoped, permission-gated)

- `GET /api/v1/projects/{project_id}/telemetry/latest` (telemetry.view) —
  latest Atmos device state per device (status, sensor_ok, thresholds) plus
  live flags: `is_live` (stored reading within 60s), `sensor_active`
  (live and sensor_ok), `age_seconds`, `device_status`.
- `GET /api/v1/projects/{project_id}/telemetry/tenmin` and
  `.../telemetry/hourly` and `.../telemetry/sixhourly`
  (`from`/`to`/`device_id` optional, telemetry.view) — tier records,
  oldest first.
- `GET /api/v1/projects/{project_id}/telemetry/series`
  (`device_id`, `from`, `to`, `granularity=auto|15s|10min|hourly|6hourly`;
  telemetry.view) — unified graph points `{ts, temperature_c,
  relative_humidity_pct, samples}` (averages, with `*_min`/`*_max` on
  aggregate tiers); `auto` picks by span and falls back to coarser tiers.
- `POST /api/v1/projects/{project_id}/telemetry/rollup`
  (`include_current`, `device_id`; telemetry.export) — run the full ladder
  (15s -> 10min -> hourly -> 6-hourly) and prune each finer tier.
- `GET /api/v1/projects/{project_id}/telemetry/export` (`format= csv|json`,
  `granularity= raw|tenmin|hourly|6hourly`, `device_id`, `from`/`to`;
  telemetry.export) — CSV/JSON downloads per tier.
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

- Admin console: Telemetry & Atmos page (nav `/telemetry`) shows live
  status (LIVE/OFFLINE + sensor ACTIVE/INACTIVE + age) with 15s
  auto-refresh, an SVG line graph with range (30m-30D) and
  temperature/humidity filters and threshold lines, hourly + 6-hourly
  tables, alerts, Atmos status logs with super-admin delete/clear controls
  (backend-enforced `logs.delete`, audited), CSV/JSON exports and a manual
  rollup-ladder trigger.
- Mobile: Telemetry screen shows the same live status with manual refresh
  and 15s auto-polling, a react-native-svg line graph with range/field
  filters and threshold lines, hourly + 6-hourly tables, recent 15s
  readings, and download buttons (CSV/JSON, hourly + raw) that write the
  export into the app document directory.

### Verification

- `backend/tests/api/test_atmos.py` — normalisation, status-change-only
  logs/alerts, 15s ingest throttle, 10min/hourly/6-hourly ladder with
  pruning, series endpoint, export permissions, and unassigned-user access
  denial. Full backend suite: 22 passed.
