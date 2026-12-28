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

### Liveness, firmware identity and fault episodes

- **Effective status is computed from `last_seen_at` on every read**
  (`DEVICE_LIVE_WINDOW_SECONDS`, default 60s): a station with no accepted
  reading inside the window reads `offline` (helpers in
  `backend/app/services/maintenance.py`), regardless of any stale stored
  `devices.status`. New/seeded devices start `offline` with
  `last_seen_at=None`. `/telemetry/latest` returns one entry per registered
  device — including silent ones (offline, with `age_seconds`) — so a
  station never vanishes or falsely shows online.
- **Shared-port firmware gate:** COM3 may carry several projects' boards.
  A device may declare `firmware_device_id` (Atmos station: `"atmos-001"`,
  set by the seed and at registration). The gateway only forwards payloads
  whose `device_id` matches `EAUTO_FIRMWARE_DEVICE_ID`, and ingest rejects
  mismatched/missing ids with 422 **before** touching `last_seen_at` — so
  another project's data on the same port can never activate this station.
  A device is ACTIVE only while the gateway owns COM3 *and* fresh
  `atmos-001` readings arrive.
- **Fault episodes (`fault_events`, one doc per episode):** warning /
  critical / sensor_error transitions open (or touch) an episode; returning
  to normal closes it with `ended_at` + `duration_seconds`. The stale sweep
  opens an `offline` episode starting at the last-seen time when a station
  goes silent, closed with its duration on reconnect. Alerts from the
  departed status are auto-resolved. Repeated faulty readings update the
  single open episode instead of writing one log per reading.

### Slim-database retention & maintenance cycle

`run_maintenance_cycle` (API lifespan task every
`MAINTENANCE_INTERVAL_SECONDS`, and the worker) runs: rollup ladder →
stale-device sweep → retention (`DATA_RETENTION_HOURS`, default 24h).
Deleted once older than the window: raw 15s, 10-min and hourly tiers
(after rollup), info-severity project logs, resolved alerts, system events
(worker heartbeats), and duplicate `device_states` history rows.
`device_states` itself is now **one current-state document per device**
(upserted at ingest by device id). Retained long-term: `fault_events`
(episodes + durations), `telemetry_6hourly` aggregates (4/day/device,
including `sensor_error_count`), warning/error transition logs, and
`audit_logs`. Set `MAINTENANCE_ENABLED=false` to disable the in-API loop.

### Gateway control from the backend

- `GET /api/v1/admin/gateway/status`, `POST /api/v1/admin/gateway/start`,
  `POST /api/v1/admin/gateway/stop` (super_admin/admin only, audited;
  `backend/app/services/gateway_control.py`). Start spawns the gateway
  detached (own process group on Windows, survives API restarts) using the
  backend venv Python when present (pyserial lives there), appending to
  `device-gateway/gateway.log`; status reports pid, managed-by-backend,
  serial ports present and the log tail. The gateway writes
  `device-gateway/gateway.pid`, so a manually launched gateway is also
  detected and stoppable from the backend. If the Serial Monitor holds
  COM3, start succeeds but the log tail shows the retry/`Access is denied`
  lines until the monitor is closed.

### UI

- Admin console: Telemetry & Atmos page (nav `/telemetry`) shows live
  status (LIVE/OFFLINE + sensor ACTIVE/INACTIVE + age) with 15s
  auto-refresh, an SVG line graph with range (30m-30D) and
  temperature/humidity filters and threshold lines, hourly + 6-hourly
  tables, alerts, Atmos status logs with super-admin delete/clear controls
  (backend-enforced `logs.delete`, audited), CSV/JSON exports and a manual
  rollup-ladder trigger.
- Mobile: tapping a station (e.g. Atmos Station 001) opens its own tabbed
  report dashboard (Overview / Live / Charts / Records / Errors) with
  line/area/bar/dots graphs, threshold-aware colouring and labels, premium
  sensor-error and record cards, and CSV/JSON exports. The project landing
  page shows the gateway Start/Stop control (Atmos projects only) alongside
  the Atmos dashboard and Project logs buttons, and the same control is on
  the station page. Backend polling is **opt-in per project/device**: a
  "Live refresh" toggle (off by default, remembered per project in secure
  storage) enables the 15s poll; otherwise data loads once on open and via
  the manual Refresh button, keeping backend load minimal.

### Verification

- `backend/tests/api/test_atmos.py` — normalisation, status-change-only
  logs/alerts, 15s ingest throttle, 10min/hourly/6-hourly ladder with
  pruning, series endpoint, export permissions, gateway-endpoint gating,
  and unassigned-user access denial.
- `backend/tests/api/test_device_liveness_retention.py` — unplugged station
  reads offline everywhere (single offline fault episode with duration),
  foreign/missing firmware `device_id` rejected without activating the
  device, sensor-fault episode lifecycle, and the 24h retention keep/delete
  matrix.
- `backend/tests/api/test_gateway_control.py` — backend gateway
  start/stop/status bookkeeping with a faked process (spawn-once, pidfile
  detection of externally started gateways, stale pidfile cleanup).
  Full backend suite: 30 passed. Mobile: `npm run typecheck` clean.
