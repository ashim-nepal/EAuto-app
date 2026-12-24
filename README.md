# EAuto — Embedded Automation

One platform for monitoring, managing, controlling and automating embedded/IoT
projects: shared identity, permissions, project/device registry, telemetry,
commands, logs, alerts and health. First project module: **Project Atmos**
(Intelli EnvironStation).

Foundation implementation of `EAuto_Master_README_v2.md` (Phases 0–10 plus
command/device foundations). Atmos-specific logic lands after Gate E.

## Layout

```text
backend/        FastAPI modular monolith (MongoDB Atlas/local, or in-memory dev store)
mobile/         Expo React Native + TypeScript — runs in Expo Go, no dev client needed
admin-web/      React + TypeScript + Vite super-admin console
worker/         Persistent worker process (heartbeat; MQTT/automation next)
device-gateway/ Arduino Uno USB serial → API bridge (pySerial)
shared/         API contract examples (telemetry/command/ack envelopes)
docs/           Architecture, local setup, device protocol, permissions, Atmos module
.vscode/        Launch configs + tasks (backend debug, expo start, admin dev, tests)
```

## Prerequisites (already present on this machine)

- Python 3.11, Node.js LTS (npm), Git
- **Mobile:** only the free **Expo Go** app on your phone. No Android Studio,
  no emulator, no custom dev build, no extra mobile tooling to install.
- Optional: MongoDB Atlas account for persistence (see below).

## Quick start (VS Code)

Open this folder in VS Code. Recommended extensions are listed in
`.vscode/extensions.json`. Dependencies are already installed
(`backend/.venv`, `mobile/node_modules`, `admin-web/node_modules`) and a local
`backend/.env` / `admin-web/.env.local` are already created for development.

### 1. Backend (FastAPI)

```powershell
cd backend
# (venv already created) — if needed:  python -m venv .venv ; .\.venv\Scripts\pip install -r requirements-dev.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 0.0.0.0 --port 8000
```

Or in VS Code: **Run and Debug → “EAuto Backend (uvicorn)”**, or
**Terminal → Run Task → `backend: run`**.

Check: http://127.0.0.1:8000/ · docs http://127.0.0.1:8000/docs ·
liveness `/api/v1/health/live` · public status `/api/v1/public/service-status`

> Bind `0.0.0.0` (not just `127.0.0.1`) so your phone can reach the API over Wi-Fi.
> Allow Python through Windows Firewall if prompted.

### 2. Admin web

```powershell
cd admin-web
npm run dev        # http://127.0.0.1:5173
```

Sign in as super-admin (below), then manage users, project access, devices,
health and logs.

### 3. Mobile app — Expo Go (phone on same Wi-Fi)

1. Set the API address to **this PC's LAN IP** in `mobile/app.json`
   (`expo.extra.apiBaseUrl`). Currently set to `http://192.168.1.85:8000`.
   (Find yours: `ipconfig` in PowerShell. Android emulator would use
   `http://10.0.2.2:8000` instead.)
2. Start the dev server:

   ```powershell
   cd mobile
   npx expo start
   ```

   …or VS Code task **`mobile: expo start (Expo Go)`**.
3. Install **Expo Go** on your phone, scan the QR code, and sign in.

`localhost` on a phone points at the phone itself — never use it for the API
from a physical device.

## Demo accounts (development seed only)

Auto-created on first backend start when the database is empty
(`SEED_DEMO=true`, disabled in production):

| Account | Password | Role |
|---|---|---|
| `superadmin@eauto.local` | `Superadmin@123` | super-admin — **must set a new password at first sign-in** (forced-change flow below) |
| `demo@eauto.local` | `DemoUser123!` | user, **operator** on Project Atmos |

Set/update the super-admin directly in the configured MongoDB (Atlas) with:

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.cli ensure-superadmin --email superadmin@eauto.local --password "Superadmin@123"
```

This hashes the password (Argon2id), sets `must_change_password=true`, activates
the account, and revokes its existing sessions.

Seed also creates project `project-atmos` and device `device-atmos-001`
(ESP32 demo, capabilities: temperature/humidity reads, `led.green.set`,
`buzzer.set`). Its device API key is printed by `python -m app.cli seed-demo`
when seeding manually; registering a new device in admin-web shows its key once.

Change/disable these before any non-local deployment. Real deployments use an
empty database + `python -m app.cli create-superadmin`.

## Database: in-memory dev store vs MongoDB Atlas

- With `MONGODB_URI=` empty (current local `.env`), the backend runs on an
  in-memory store: perfect for Expo Go demos, but **data resets on restart**
  and admin health reports `mode: memory`.
- For persistence, set in `backend/.env`:

  ```dotenv
  MONGODB_URI=mongodb+srv://<user>:<url-encoded-password>@<cluster>/<db>?retryWrites=true&w=majority
  MONGODB_DATABASE=eauto_dev
  ```

  On startup it pings MongoDB, creates spec §9.3 indexes, and serves from
  Atlas (or local MongoDB). Never commit a filled `.env`; never put the URI or
  `JWT_SECRET` in mobile/admin bundles.

## Try the flows

1. **Login + service check:** mobile login shows Checking/Available/Unavailable
   from the generic public endpoint (no infrastructure details leak).
2. **Telemetry:** open Project Atmos → Telemetry (empty at first). Ingest one:

   ```powershell
   # Use a device key from admin-web → Devices → Register device (shown once)
   curl.exe -X POST http://127.0.0.1:8000/api/v1/devices/<device-id>/telemetry `
     -H "Content-Type: application/json" -H "X-Device-Key: <key>" `
     -d "{\"protocol_version\":1,\"message_type\":\"telemetry\",\"message_id\":\"m-1\",\"payload\":{\"temperature_c\":28.4,\"relative_humidity_pct\":63.0}}"
   ```

   Refresh the mobile telemetry screen — the point appears. Duplicate
   `message_id` values are de-duplicated.
3. **Remote command:** mobile → device → Remote controls → send `led.green.set`.
   Status stays **Pending** (honest: no MQTT broker in dev) until a device acks:

   ```powershell
   curl.exe -X POST http://127.0.0.1:8000/api/v1/commands/<command-id>/ack `
     -H "Content-Type: application/json" -H "X-Device-Key: <key>" `
     -d "{\"status\":\"executed\",\"result\":{\"on\":true}}"
   ```
4. **Logs:** the command appears in Project logs. The demo operator cannot
   clear logs (no `logs.delete`); a project-admin/super-admin can — soft-delete
   only, audited, telemetry untouched (see Audit logs in admin-web).
5. **Access control:** admin-web → Users → revoke a session, or Projects →
   revoke access, then watch the mobile app lose that project on next refresh.

## Passwords: forced change + triple-checked changes

- Accounts flagged `must_change_password` (bootstrap super-admin, super-admin
  resets) are **locked by the backend** to only `/auth/me`, `/auth/refresh`,
  `/auth/logout*` and `/auth/change-password` — every other endpoint returns
  `403 password_change_required`. Mobile and admin-web detect the flag and
  force the change screen before anything else renders.
- Self-service change (`POST /api/v1/auth/change-password`, in mobile Profile
  and admin Settings) is **triple-checked twice over**: the UI requires
  (1) current password re-entered exactly, (2) new password entered twice and
  matching, (3) full policy — min. 12 chars with upper/lower/digit/symbol,
  different from current — and the **server re-verifies all of it**
  independently (Argon2id hash check, both confirmations, policy, reuse).
  On success all *other* sessions are revoked.
- Super-admins can also reset any user from admin-web → Users → Reset password
  (temporary password + forced change at next sign-in + sessions revoked).

## Expo Go not loading? (Windows firewall + network checklist)

Verified on this machine: `expo-doctor` 18/18, Metro serves its manifest at
`http://<PC-LAN-IP>:8081/`, and the API answers on the LAN IP. The usual
blocker is **Windows Firewall**: if Node.js has a *Block* inbound rule, your
phone can never reach Metro (port 8081) and Expo Go hangs/blank-screens.
One-time fix — run PowerShell **as Administrator**:

```powershell
netsh advfirewall firewall set rule name="Node.js JavaScript Runtime" newaction=allow
netsh advfirewall firewall add rule name="EAuto Backend 8000" dir=in action=allow protocol=TCP localport=8000 profile=private
netsh advfirewall firewall add rule name="EAuto Expo Metro 8081" dir=in action=allow protocol=TCP localport=8081 profile=private
```

Then confirm: phone and PC on the **same Wi-Fi** (not guest/VPN/hotspot
isolation), backend started with `--host 0.0.0.0`, `mobile/app.json`
`apiBaseUrl` = this PC's current LAN IP (`ipconfig`), and restart Expo with a
cleared cache (`npm run start:clear` in `mobile/`).

## Sessions & security (implemented, spec §7–8)

- Access token: JWT, 15 min, in memory. Refresh token: opaque, hashed at rest,
  **rotated on every refresh**, stored on mobile in `expo-secure-store`
  (never AsyncStorage). Absolute **7-day** per-device session, enforced
  server-side; reuse of an old refresh token revokes the session.
- Passwords: Argon2id. Login failures are generic. Login + public status are
  rate-limited.
- Roles: `super_admin` / `admin` / `user` + per-project permission keys with
  viewer/operator/project_admin presets. Every protected endpoint re-checks
  server-side; UI hiding is never the authorization boundary.
- CLI bootstrap only when no super-admin exists:
  `cd backend` → `.\.venv\Scripts\python.exe -m app.cli create-superadmin`.

## Tests & checks

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q          # 14 API tests (auth, rotation, RBAC, forced/triple-checked password flow, telemetry, logs, health, commands)

cd ..\mobile
npm run typecheck                                # tsc --noEmit
npx expo export --platform android --output-dir "$env:TEMP\eauto-export-android"   # Metro bundle proof for Expo Go

cd ..\admin-web
npm run build                                    # tsc + vite build
```

## Optional processes

```powershell
cd worker
..\backend\.venv\Scripts\python.exe main.py      # heartbeat → admin Service health

cd device-gateway                                  # Arduino Uno over USB
pip install -r requirements.txt
$env:EAUTO_DEVICE_ID="<device-id>"; $env:EAUTO_DEVICE_KEY="<key>"; $env:EAUTO_SERIAL_PORT="COM5"
python serial_gateway.py
```

## Known foundation limits (by design)

- No MQTT broker wired yet (`MQTT_ENABLED=false`): remote commands remain
  `pending` until device ack; worker/automation evaluation is Phase 11/12.
- No Atlas provider metrics on free tiers — admin health honestly reports
  `provider_metrics: unavailable` instead of inventing numbers.
- Charts are dependency-free bar views (Expo Go-safe); replace with a chart
  library when a dev-client/native build exists.
- Local Wi-Fi/BLE direct control is specced (§13.1) but not yet implemented —
  it needs physical-device testing and authenticated pairing.

See `docs/` for architecture, setup, protocol and permissions references.
