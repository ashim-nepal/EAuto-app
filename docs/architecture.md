# EAuto architecture (foundation)

Modular monolith FastAPI backend + Expo mobile + Vite admin web, sharing
`/api/v1`. See `EAuto_Master_README_v2.md` §3 for the full diagram.

- **backend/** — FastAPI (auth, RBAC, projects, devices, telemetry, commands,
  logs, alerts, automations, health/admin APIs). MongoDB via Motor when
  `MONGODB_URI` is configured; in-memory dev store otherwise.
- **mobile/** — Expo (Expo Go) React Native + TypeScript. Refresh token in
  `expo-secure-store`; access token in memory.
- **admin-web/** — React + TypeScript + Vite, react-router-dom.
- **worker/** — persistent heartbeat process (MQTT/automation in Phase 11/12).
- **device-gateway/** — Arduino USB serial → API bridge (pySerial).
- **shared/api-contracts/** — versioned JSON envelopes + OpenAPI at `/docs`.

Security invariants: backend enforces every permission; public
`/public/service-status` reveals only generic availability; device API keys
are hashed at rest; seven-day sessions are enforced server-side.
