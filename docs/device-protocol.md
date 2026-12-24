# Device protocol (v1)

HTTP (now) and MQTT (same envelopes) over authenticated channels.

Telemetry ingest (device key header):

```
POST /api/v1/devices/{device_id}/telemetry
X-Device-Key: <key shown once at registration>
{"protocol_version":1,"message_type":"telemetry","message_id":"m-1","payload":{"temperature_c":28.4,"relative_humidity_pct":63.0}}
```

Remote command lifecycle: create (user, `device.control.remote`, capability
checked) → `pending` → device ack via `POST /api/v1/commands/{id}/ack`
(X-Device-Key) → `executed|rejected|failed`. Expired pending commands flip to
`expired` on read. Without an MQTT broker commands honestly stay `pending`.

MQTT topics: `eauto/v1/{project_id}/{device_id}/telemetry|command|ack|status|config`
(TLS + per-device ACLs when enabled). Envelopes: `shared/api-contracts/schemas/`.

Local control (Wi-Fi/BLE direct) is a separate path: authenticated pairing,
dead-man movement controls, firmware-side bounds + e-stop. Local actions are
NOT written to central command logs (spec §11.2).
