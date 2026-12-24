# Shared API contracts

Both clients (Expo mobile, admin web) call the same versioned API: `/api/v1/...`.
The authoritative contracts are the FastAPI OpenAPI document at `GET /docs`
(backend) and the Pydantic schemas under `backend/app/schemas/`.

JSON envelope examples (also in `schemas/`):

- `telemetry.envelope.json` — device telemetry (§14.1)
- `command.envelope.json` — remote command (§14.2)
- `command_ack.envelope.json` — device acknowledgement (§14.3)

Topic pattern: `eauto/v1/{project_id}/{device_id}/telemetry|command|ack|status|config`
(TLS, per-device credentials, topic-level ACLs).
