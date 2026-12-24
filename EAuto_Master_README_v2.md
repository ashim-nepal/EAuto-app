# EAuto — Embedded Automation

## Master README, Architecture, Setup and Implementation Blueprint

**Document version:** 2.0  
**Status:** Foundation specification — implement this before Project Atmos integration  
**Platform:** EAuto (Embedded Automation)  
**First project module:** Project Atmos — Intelli EnvironStation  
**Primary backend:** Python + FastAPI  
**Primary database:** MongoDB Atlas (with optional local MongoDB for development)  
**Mobile application:** React Native + TypeScript  
**Administration dashboard:** React + TypeScript (web)  
**Device communication:** USB serial, local Wi-Fi/BLE, MQTT  
**Architecture:** Modular monolith with separately deployed persistent workers where required

---

# 1. Product vision

EAuto is a reusable platform for monitoring, managing, controlling and automating multiple embedded and IoT projects from one application ecosystem.

EAuto is not a separate backend for every hardware project. It is one platform with shared identity, permissions, projects, devices, telemetry, commands, logs, automation, health monitoring and analytics. Each project contributes its own module, device capabilities, data definitions, controls and domain rules.

Project Atmos is the first project module. Future robotics, sensor, home-automation and embedded projects should reuse the platform rather than duplicate its foundation.

## 1.1 Core product goals

- One account and authentication system.
- One project and device registry.
- Project-specific access assigned by an administrator.
- A React Native application for ordinary users and authorised operators.
- A web administration console for super-admin and administrator operations.
- One FastAPI backend used by local development and cloud deployment.
- MongoDB database support with connection, read and write health checks.
- Project-specific telemetry, logs, alerts, analytics and controls.
- Local device control that can work without cloud access where the hardware and network allow it.
- Remote device control through authenticated backend and device messaging.
- Automation rules and execution history.
- A platform that can grow without redesigning its core for every new project.

## 1.2 Non-goals for the first foundation release

Do not begin with:
- AI agents that can directly issue arbitrary hardware commands.
- A visual no-code automation builder.
- Microservices for every module.
- Complex enterprise billing or organisation management.
- Public unauthenticated device endpoints.
- A fully featured robotics controller before a real ESP32/robot is available.

Build a secure, tested foundation first. Add project-specific functionality only after the foundation acceptance checklist passes.

---

# 2. Applications and user experience

EAuto has two client applications that use the same FastAPI API and shared data contracts.

## 2.1 EAuto Mobile — React Native

The mobile application is the primary everyday interface for normal users, operators and project administrators.

Initial navigation:

1. Login
2. Home / Overview
3. My Projects
4. Project Details
5. Devices
6. Live Monitor
7. Controls
8. Alerts
9. Logs / Activity (permission dependent)
10. Profile and session settings

Project screens should be capability-driven. A project can expose monitoring pages, charts, controls or automation depending on its registered module and the signed-in user's permissions.

Mobile responsibilities:
- Authenticate users and retain a device session securely.
- Show only projects and actions the user is permitted to access.
- Show database availability on the login screen without revealing internal database details.
- Display system and device connectivity states.
- Read telemetry and history.
- Show charts, alerts and project logs.
- Send authorised remote commands through FastAPI.
- Offer local Wi-Fi or BLE control when a project/device supports it.
- Show command pending, acknowledged, executed, rejected, failed and expired states.
- Keep local-control actions out of central command logs by default, as defined in the logging policy.
- Handle offline, stale, loading, empty and error states clearly.

## 2.2 EAuto Admin Console — React web

The web dashboard is the administrative and operational console. It is separate from the React Native app but uses the same backend.

Recommended sections:
- Platform overview
- Users and roles
- Project access assignments
- Projects and project modules
- Device registry and device credentials
- Database health
- Backend/service health
- MQTT and worker health
- Telemetry and analytics
- Alerts and incidents
- Project logs and audit logs
- Remote command history
- Automation rules and execution history
- System configuration
- Backups, retention and exports (as supported by hosting provider)

The admin console must not bypass backend permissions. Hiding a button in the UI is not authorization; every administrative operation must be checked by FastAPI.

## 2.3 Shared API

Both clients call the same versioned API:

`/api/v1/...`

Hardware never connects directly to MongoDB. Mobile and web clients never receive MongoDB credentials. Devices use device-specific credentials and a restricted device protocol.

---

# 3. High-level architecture

```text
                         +----------------------------+
                         | EAuto Admin Web (React)    |
                         +--------------+-------------+
                                        |
                         +--------------v-------------+
                         | EAuto Mobile (React Native)|
                         +--------------+-------------+
                                        |
                                   HTTPS / WSS
                                        |
                         +--------------v-------------+
                         | EAuto API — FastAPI        |
                         | Auth / RBAC / Projects     |
                         | Devices / Telemetry        |
                         | Commands / Logs / Health   |
                         +-----+-------------+--------+
                               |             |
                        MongoDB Atlas    Event / Queue
                               |             |
                               |       +-----v----------+
                               |       | Worker         |
                               |       | Automation     |
                               |       | MQTT consumer  |
                               |       | Scheduled jobs |
                               |       +-----+----------+
                               |             |
                               |       +-----v----------+
                               |       | MQTT Broker    |
                               |       +-----+----------+
                               |             |
                 +-------------+-------------+----------------+
                 |                           |                |
          ESP32 / Wi-Fi                 Other IoT        Local network
          MQTT / TLS                    devices           Wi-Fi / BLE
                 |
          Sensors / motors /
          servos / relays

 Arduino Uno --USB--> Python Serial Gateway --HTTPS--> EAuto API
```

## 3.1 Responsibilities

**FastAPI**
- Authentication and session management.
- Role and project permission checks.
- Project/device registry.
- Telemetry ingestion and retrieval.
- Command creation, authorization and lifecycle.
- Log, alert and audit APIs.
- Health and readiness APIs.
- Admin operations.
- WebSocket/SSE client updates where deployment supports them.

**MongoDB**
- User and role data.
- Sessions/refresh-token metadata.
- Projects and access grants.
- Device registry and credential metadata.
- Telemetry and latest state.
- Commands and acknowledgements.
- Logs, events, alerts and audit history.
- Automation definitions and execution history.

**Worker**
- Persistent MQTT subscription.
- Automation execution.
- Scheduled tasks.
- Retry and delivery handling.
- Notifications and report generation.
- Periodic device stale/offline evaluation.

**MQTT broker**
- Device telemetry and status delivery.
- Remote command delivery.
- Device acknowledgements.
- Per-device topic authorization.

**Python serial gateway**
- Bridges Arduino USB serial messages to the API.
- Validates JSON lines.
- Reconnects and retries safely.
- Does not become part of the mobile application.

---

# 4. Local and cloud deployment strategy

The same backend code and configuration model must work locally and in the cloud. Do not maintain separate local and production implementations.

## 4.1 Local development

Recommended local setup:
- Python virtual environment for FastAPI.
- MongoDB Atlas development database, or local MongoDB.
- React Native development build on a physical Android phone or emulator.
- React web admin console.
- Optional local MQTT broker such as Mosquitto when device messaging is introduced.
- Optional local worker process.
- USB serial gateway for Arduino Uno.

Local environment variables select the database, API origins and optional services. Never hard-code a database URI or secret in source code.

## 4.2 Cloud deployment

Suggested separation:
- MongoDB Atlas: hosted database.
- React admin web: Vercel or another static/web host.
- FastAPI: a Python-compatible host that supports the API workload.
- Worker: an always-on container or worker host.
- MQTT broker: managed MQTT provider or separately hosted broker.
- Mobile app: Android/iOS build distributed to users; it calls the cloud API.

Vercel can be used for the web application and may be suitable for request-driven FastAPI functions. Do not rely on short-lived serverless functions for permanent MQTT subscriptions, serial listeners, infinite loops or always-running workers. Keep the backend portable so it can be deployed to a VPS/container if persistent processes or long-lived connections require it.

## 4.3 Development and production isolation

Use separate databases and credentials:
- `eauto_dev`
- `eauto_test`
- `eauto_prod`

Do not use production credentials in local test files. Do not let test scripts clear production collections. Require an explicit environment confirmation before destructive administrative tasks.

---

# 5. Recommended technology stack

| Area | Technology | Purpose |
|---|---|---|
| Backend | Python, FastAPI | API and application services |
| Validation | Pydantic | Request/response contracts |
| Database | PyMongo async API, MongoDB Atlas | Persistence |
| Mobile | React Native + TypeScript | User-facing mobile app |
| Mobile navigation | React Navigation | Screen navigation |
| Secure mobile storage | Expo SecureStore or platform keychain/keystore integration | Refresh-token storage |
| Admin web | React + TypeScript + Vite | Super-admin console |
| Web styling | CSS/Tailwind or chosen component system | Consistent interface |
| Charts | Recharts (web), suitable RN chart library | Telemetry visualisation |
| Device messaging | MQTT over TLS | Remote IoT messaging |
| Local control | Wi-Fi HTTP/WebSocket and/or BLE | Direct local device control |
| Arduino gateway | Python + pySerial | USB serial bridge |
| Realtime | WebSocket/SSE plus REST recovery | UI updates |
| Worker | Python process/container | Persistent tasks |
| Tests | pytest, HTTPX, React Native testing tools | Quality |
| Hosting | Web host + API host + worker/broker host | Deployment |

Start with a modular monolith. Keep modules internally separated; split services only when there is a concrete operational reason.

---

# 6. Repository structure

Use a monorepo so the backend, mobile app, admin console and shared API contracts remain versioned together.

```text
eauto/
├── README.md
├── .gitignore
├── .env.example
├── docs/
│   ├── architecture.md
│   ├── setup-local.md
│   ├── deployment.md
│   ├── security.md
│   ├── api-reference.md
│   ├── database-model.md
│   ├── device-protocol.md
│   ├── permissions-matrix.md
│   ├── operations-runbook.md
│   └── project-modules/
│       └── atmos.md
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── security.py
│   │   │   ├── permissions.py
│   │   │   ├── logging.py
│   │   │   └── errors.py
│   │   ├── api/v1/
│   │   │   ├── router.py
│   │   │   └── endpoints/
│   │   │       ├── auth.py
│   │   │       ├── users.py
│   │   │       ├── projects.py
│   │   │       ├── access.py
│   │   │       ├── devices.py
│   │   │       ├── telemetry.py
│   │   │       ├── commands.py
│   │   │       ├── logs.py
│   │   │       ├── alerts.py
│   │   │       ├── automations.py
│   │   │       ├── health.py
│   │   │       └── admin.py
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── repositories/
│   │   ├── services/
│   │   ├── infrastructure/
│   │   │   ├── database/
│   │   │   ├── mqtt/
│   │   │   ├── realtime/
│   │   │   └── local_devices/
│   │   ├── workers/
│   │   └── modules/
│   │       └── atmos/
│   ├── tests/
│   │   ├── unit/
│   │   ├── integration/
│   │   └── api/
│   ├── requirements.txt
│   └── .env.example
├── mobile/
│   ├── app.json
│   ├── package.json
│   └── src/
│       ├── app/
│       ├── navigation/
│       ├── components/
│       ├── features/
│       │   ├── auth/
│       │   ├── home/
│       │   ├── projects/
│       │   ├── devices/
│       │   ├── telemetry/
│       │   ├── controls/
│       │   ├── alerts/
│       │   ├── logs/
│       │   └── profile/
│       ├── services/
│       ├── storage/
│       ├── hooks/
│       ├── types/
│       └── theme/
├── admin-web/
│   ├── package.json
│   └── src/
│       ├── app/
│       ├── layouts/
│       ├── components/
│       ├── features/
│       │   ├── overview/
│       │   ├── users/
│       │   ├── projects/
│       │   ├── access/
│       │   ├── devices/
│       │   ├── database-health/
│       │   ├── backend-health/
│       │   ├── logs/
│       │   ├── audit/
│       │   └── settings/
│       ├── services/
│       └── types/
├── device-gateway/
│   ├── serial_gateway.py
│   └── requirements.txt
├── worker/
│   ├── main.py
│   └── requirements.txt
└── shared/
    └── api-contracts/
        ├── README.md
        └── schemas/
```

This is the target structure. Implement it incrementally; do not create empty files for every future feature on day one.

---

# 7. Authentication and mandatory login

All application pages and project data require authentication. The only unauthenticated application endpoints should be deliberately public, minimal endpoints such as login, session exchange and the restricted login-page database availability check.

## 7.1 Login flow

1. User opens EAuto.
2. App displays the login screen.
3. App may call the public database availability endpoint.
4. Endpoint returns only a generic status such as `available` or `unavailable`.
5. User submits credentials.
6. Backend verifies credentials and account status.
7. Backend creates a session for this user and this installation/device.
8. Backend returns a short-lived access token and a refresh token.
9. Mobile app stores refresh credentials in OS-protected secure storage.
10. App loads the user's profile, permitted projects and permissions.
11. Protected screens become available.

If login fails, the user remains on the login screen. Do not render protected project information before authentication.

## 7.2 One-week per-device session

Required product behaviour:
- A successful login creates a device-specific session.
- Session absolute lifetime is seven days from login.
- At or after the seven-day expiry, the session must no longer be refreshable.
- User must sign in again.
- Logout revokes the current session.
- Admin can revoke all sessions for a user or selected sessions.
- Password reset, account disablement and security events can revoke sessions.
- A user can view and revoke their signed-in devices/sessions if that feature is enabled.

Recommended implementation:
- Short-lived access token, e.g. 10–20 minutes.
- Opaque, high-entropy refresh token stored hashed in the database.
- Refresh-token rotation on every refresh.
- Session record contains `user_id`, `device_id`, token hash, `created_at`, `expires_at`, `last_used_at`, `revoked_at`, and optional device label.
- Enforce the seven-day absolute session expiry on the server, not only in the app.
- Store refresh token in iOS Keychain / Android Keystore-backed secure storage, never ordinary AsyncStorage.
- Keep access token in memory where practical.
- On app launch, attempt refresh; if expired/revoked, clear local credentials and show login.
- Do not trust client clock for expiry decisions.

A seven-day session is an absolute maximum, not a reason to issue a seven-day bearer access token. Short-lived access tokens limit exposure if one is copied.

## 7.3 Password handling

- Hash passwords using Argon2id or another current, deliberately slow password-hashing scheme.
- Never store plaintext passwords.
- Rate-limit login and password-reset attempts.
- Use generic login errors to reduce account enumeration.
- Require strong random secrets in production.
- Provide a secure first-super-admin bootstrap process; never ship a default public admin password.
- Require super-admin password change on initial setup if a bootstrap credential is used.
- Consider MFA for super-admin accounts before public deployment.

## 7.4 Public login-page database check

The login page should provide a **Check service availability** action.

Public endpoint:

`GET /api/v1/public/service-status`

Example response:

```json
{
  "status": "available",
  "message": "EAuto sign-in service is available",
  "checked_at": "UTC timestamp"
}
```

Requirements:
- No authentication required for this endpoint only.
- Return a generic status; never return MongoDB URI, host, cluster name, database name, credentials, collection names, query details, stack traces or provider account information.
- Rate-limit requests and apply caching/short timeouts to prevent abuse.
- Do not expose detailed database diagnostics to anonymous users.
- If database check fails, return a generic unavailable status and appropriate HTTP status.
- The login UI must distinguish `Checking`, `Available`, `Unavailable` and `Could not check`.
- A healthy database does not mean login will succeed; credentials and account status are still checked separately.
- Do not allow database check failure messages to bypass authentication or reveal private data.

The authenticated admin health endpoint may expose more detail to authorised administrators.

---

# 8. Roles, super-admin and project-level access control

EAuto must support platform-wide roles and project-specific grants. A user's role on one project must not automatically grant access to another project.

## 8.1 Platform roles

Recommended roles:

**Super-admin**
- Full platform administration.
- Create, disable and manage users.
- Assign platform roles.
- Create, edit, archive and delete projects subject to safeguards.
- Grant and revoke project permissions.
- View system, database, worker and broker health.
- View platform-wide audit logs.
- Manage device registrations and credential revocation.
- Configure retention and operational settings.
- Revoke user sessions.
- Perform destructive operations only with confirmation and audit records.

**Admin**
- Manage assigned projects and users/access within the permitted administrative scope.
- Manage devices, project settings and project logs.
- Cannot grant super-admin privileges or change global security settings.

**Normal user**
- Sees only projects explicitly assigned to them.
- Has only the capabilities granted for each project.
- May be viewer, operator or project administrator depending on the grant.

A platform role and a project grant are separate concepts.

## 8.2 Project permission model

Use explicit permission keys, for example:

- `project.view`
- `telemetry.view`
- `telemetry.export`
- `logs.view`
- `logs.delete`
- `alerts.view`
- `alerts.acknowledge`
- `device.view`
- `device.manage`
- `device.control.local`
- `device.control.remote`
- `automation.view`
- `automation.manage`
- `project.settings.manage`
- `project.users.manage`

Suggested project access presets:

| Preset | Typical access |
|---|---|
| Viewer | View project, devices, telemetry, charts and alerts |
| Operator | Viewer plus permitted device controls and alert acknowledgement |
| Project admin | Operator plus project devices, settings, logs and access management |
| Custom | Admin chooses individual permissions |

A project can grant a custom subset. The backend must evaluate the actual permission key on every protected request.

## 8.3 Access assignment workflow

1. Admin creates or selects a user.
2. Admin selects a project.
3. Admin assigns a preset or custom permissions.
4. Backend stores a project access grant.
5. User's next project-list request reflects the grant.
6. Revoking the grant immediately blocks subsequent API calls.
7. Existing WebSocket connections must be re-authorised or closed when access is revoked.

Never trust a `project_id`, `user_id`, role or permission list supplied by a client without checking it against authenticated server-side data.

## 8.4 Suggested data collections

- `users`
- `roles` (optional if role definitions are code-managed)
- `project_access`
- `sessions`
- `audit_logs`

Use unique indexes for usernames/emails as appropriate and for `(user_id, project_id)` access grants.

---

# 9. Database design

Use MongoDB collections with explicit schemas and indexes. Store UTC timestamps. Convert to the user's chosen timezone in the UI.

## 9.1 Core collections

| Collection | Purpose |
|---|---|
| `users` | Account identity, password hash, status, platform role |
| `sessions` | Device-specific login sessions and revocation |
| `projects` | Project definitions and module configuration |
| `project_access` | User-to-project permissions |
| `devices` | Device registry, hardware and capabilities |
| `device_credentials` | Hashed/managed device credential metadata |
| `device_states` | Latest reported device state and last-seen |
| `telemetry` | Append-only sensor history |
| `commands` | Remote command lifecycle and acknowledgement |
| `automations` | Automation definitions |
| `automation_runs` | Evaluations and action results |
| `alerts` | Active and historical alerts |
| `project_logs` | Project operational events intended for user-facing logs |
| `audit_logs` | Security and administrative audit history |
| `system_events` | Service lifecycle and health events |
| `notification_preferences` | Per-user alert preferences |

Do not combine all of these into one generic `logs` collection. Different record types have different retention, access and deletion requirements.

## 9.2 Project-owned data

Project data should include the relevant:
- `project_id`
- `device_id` where applicable
- UTC timestamps
- schema/protocol version
- source and event type
- actor/user identity for user-initiated operations where relevant

Derive user identity from the authenticated session. Do not accept user ownership as a trusted client field.

## 9.3 Indexes

Create and test indexes for common queries:
- `users.email` or normalized username — unique.
- `sessions.token_hash` — unique.
- `sessions.user_id + expires_at`.
- `project_access.user_id + project_id` — unique.
- `devices.project_id + device_key` — unique within the intended scope.
- `telemetry.project_id + device_id + received_at`.
- `commands.project_id + device_id + created_at`.
- `project_logs.project_id + created_at`.
- `audit_logs.created_at + actor_user_id`.
- `alerts.project_id + state + created_at`.

TTL indexes may be used for expired sessions and explicitly temporary records. Do not use TTL deletion for audit records or telemetry unless the retention policy explicitly requires it.

---

# 10. Database health and backend health

Health monitoring is a first-class feature, not just a green icon.

## 10.1 Public status check (login screen)

The login screen calls only:

`GET /api/v1/public/service-status`

It reports a generic application availability result. It does not disclose internal infrastructure details.

## 10.2 Authenticated system health

Suggested endpoints:

```text
GET /api/v1/health/live
GET /api/v1/health/ready
GET /api/v1/health/summary
GET /api/v1/admin/health/database
GET /api/v1/admin/health/services
GET /api/v1/admin/health/metrics
```

Definitions:
- **Liveness:** process is alive and event loop responds.
- **Readiness:** required dependencies are available sufficiently for the API to serve traffic.
- **Database health:** connection ping plus bounded read/write checks where safe.
- **Worker health:** worker heartbeat is recent.
- **MQTT health:** broker connection/subscription status.
- **Device health:** based on heartbeat/last-seen, not database connectivity.
- **Telemetry freshness:** latest received timestamp compared with expected reporting interval.

## 10.3 Database checks

Admin health view should show:
- MongoDB connection state.
- Ping result.
- Read check result.
- Write check result using a safe health-check record or dedicated health collection.
- Latency and last successful check.
- Error category without secrets.
- Connection pool/timeout indicators where available.
- Atlas storage/cluster metrics only when provider APIs and permissions make them available.

Do not assume MongoDB Atlas Free exposes every metric. Display `Unavailable` or `Not provided by hosting tier` rather than inventing values.

Use short timeouts and avoid running a write probe on every page render. Cache health results briefly and execute checks on demand or at a controlled interval.

## 10.4 Health UI states

Every health component supports:
- Checking
- Healthy
- Degraded
- Unavailable
- Unknown / not configured

A database outage must not be represented as a healthy login service. The login screen should explain that sign-in may be unavailable and let the user retry.

---

# 11. Logs, events, audit records and deletion policy

EAuto must keep different records separate.

## 11.1 Record types

**Project logs**
- User-facing project activity.
- Telemetry received, device state transitions, alerts, remote commands, automation results and project errors.

**Audit logs**
- Security-sensitive actions: login, logout, access grant/revoke, user role changes, project deletion, credential rotation, log deletion and admin settings changes.
- Audit records should be append-only for normal administrators and should not be deletable through ordinary project-log controls.

**System logs**
- Backend, worker, database and broker diagnostics.
- Avoid storing secrets or sensitive payloads.

**Telemetry**
- Sensor readings used for graphs and analysis.
- Not a log entry and not deleted when project logs are cleared.

**Commands**
- Remote command records and acknowledgements.
- Kept separately so command lifecycle can be audited.

## 11.2 Local versus remote control logging

Required default policy:

| Action | Central command log |
|---|---|
| Local joystick movement | No |
| Local motor-speed adjustment | No |
| Local servo adjustment | No |
| Local LED/relay test | No |
| Local-control diagnostic in app memory | Optional, temporary |
| Remote command requested through EAuto API | Yes |
| Remote command acknowledgement/result | Yes |
| Automation-issued command | Yes |
| Command rejected/failed/expired | Yes |

Local direct control must not silently create remote command records. If the user later enables a separate opt-in diagnostic feature, it must be clearly labelled and must not be confused with the central remote command history.

## 11.3 Log filters and management

Required features:
- Project filter.
- Device filter.
- Event category/type filter.
- Severity filter.
- Actor/user filter where applicable.
- Date/time range.
- Text search.
- Sort newest/oldest.
- Pagination.
- Select one or many records.
- Delete selected project logs.
- Clear project logs with explicit confirmation.
- Export CSV/JSON when authorised.

Deletion rules:
- Enforce `logs.delete` server-side.
- Scope every delete query to the selected project and permitted records.
- Use soft-delete or archival for ordinary project logs initially.
- Offer permanent purge only to super-admin or a separately granted permission.
- Require confirmation and record the deletion action in `audit_logs`.
- Never let project-log deletion erase telemetry, audit logs, user accounts, command records or automation history by accident.
- Provide retention settings for high-volume logs and telemetry.

---

# 12. Device registry and universal capability model

Each device has:
- Stable device ID.
- Project ID.
- Device key/name.
- Hardware platform and firmware version.
- Connectivity method.
- Credential reference.
- Last-seen timestamp and connection status.
- Supported capabilities.
- Device configuration and protocol version.

Example capabilities:
```text
temperature.read
humidity.read
led.green.set
buzzer.set
servo.angle.set
motor.left.speed.set
motor.right.speed.set
robot.movement.drive
relay.channel1.set
```

The backend validates commands against registered capabilities. A UI control should only appear if the device supports the corresponding capability and the user has permission.

Do not assume every device has the same controls.

---

# 13. Local and remote device control

EAuto supports two distinct paths. They share the device capability definitions but not necessarily the transport or logging behaviour.

## 13.1 Local control

Local control is direct communication between the mobile app and a nearby device, without routing every movement command through the cloud API.

Possible transports:
- Local Wi-Fi HTTP for simple request/response controls.
- Local WebSocket for continuous state updates.
- BLE for nearby control.
- ESP32 access-point mode for setup or isolated operation.

Requirements:
- User must have local-control permission for the project/device.
- Device must expose an authenticated local control interface.
- Pairing/provisioning must establish trust; do not accept arbitrary unauthenticated local commands.
- Local control should continue when internet access is unavailable if the local link remains available.
- App must show local connection state clearly.
- Device firmware must enforce safety limits and emergency stop behaviour.
- Local control commands are not written to central command logs by default.
- Local state/telemetry may be stored centrally only if the device separately publishes telemetry and the user/project has enabled it.

For continuous movement:
- Use a dead-man control: movement stops when the user releases the control or the heartbeat times out.
- Set a short command lease/timeout.
- Include an emergency-stop action.
- Validate speed, angle and movement bounds in firmware.
- Stop safely on disconnect, malformed command or stale command.
- Do not depend on a phone-side timer alone for motor safety.

## 13.2 Remote control

Remote control always passes through the backend.

Flow:
1. User signs in.
2. User selects a project/device.
3. Backend verifies `device.control.remote`.
4. Backend validates device capability and parameters.
5. Backend creates a command record.
6. Backend publishes to the device through MQTT or an appropriate transport.
7. Device verifies command ID, expiry, capability and safe parameter bounds.
8. Device executes or rejects.
9. Device sends acknowledgement.
10. Backend updates command status and device state.
11. Mobile/web receives the final status.
12. Project log and audit record are written according to policy.

A successful HTTP response means the command was accepted for processing, not that the hardware has executed it. The UI must wait for device acknowledgement before showing `Executed`.

## 13.3 Command lifecycle

Suggested states:
- `pending`
- `published`
- `received`
- `executing`
- `executed`
- `rejected`
- `failed`
- `expired`
- `cancelled`

Every remote command should have:
- Unique command ID.
- Device ID and project ID.
- Requested action and validated parameters.
- Requesting user or automation identity.
- Created, expiry and completion timestamps.
- Delivery/acknowledgement status.
- Result or safe error code.
- Idempotency key where retries are possible.

## 13.4 Continuous movement commands

For robot movement, avoid creating an unbounded database record for every joystick frame. Use a command session or movement lease:
- Start movement session: logged.
- Periodic movement updates: coalesced or sampled according to policy.
- Stop movement: logged.
- Timeout/emergency stop: logged.
- Final session summary: duration, direction/mode and outcome.

This preserves accountability without overwhelming MongoDB.

---

# 14. MQTT and device protocol

Use a versioned JSON envelope. Keep the protocol independent from the specific project module.

## 14.1 Telemetry example

```json
{
  "protocol_version": 1,
  "message_type": "telemetry",
  "device_id": "device-001",
  "project_id": "project-atmos",
  "message_id": "unique-message-id",
  "sequence": 124,
  "recorded_at": "UTC timestamp",
  "payload": {
    "temperature_c": 28.4,
    "relative_humidity_pct": 63.0
  }
}
```

## 14.2 Command example

```json
{
  "protocol_version": 1,
  "message_type": "command",
  "command_id": "unique-command-id",
  "device_id": "device-001",
  "action": "servo.angle.set",
  "parameters": {
    "angle_degrees": 90
  },
  "issued_at": "UTC timestamp",
  "expires_at": "UTC timestamp"
}
```

## 14.3 Acknowledgement example

```json
{
  "protocol_version": 1,
  "message_type": "command_ack",
  "command_id": "unique-command-id",
  "device_id": "device-001",
  "status": "executed",
  "result": {
    "angle_degrees": 90
  },
  "reported_at": "UTC timestamp"
}
```

## 14.4 Topic pattern

```text
eauto/v1/{project_id}/{device_id}/telemetry
eauto/v1/{project_id}/{device_id}/command
eauto/v1/{project_id}/{device_id}/ack
eauto/v1/{project_id}/{device_id}/status
eauto/v1/{project_id}/{device_id}/config
```

Use TLS, unique device credentials and topic-level ACLs. A device must only publish/subscribe to its own authorised topics. Commands require expiry, duplicate handling and device-side safety validation.

---

# 15. Project module architecture

Each project is a module plugged into the platform core.

A module may define:
- Project metadata and module version.
- Device types.
- Telemetry field definitions and units.
- Capability definitions.
- Project-specific validation.
- Thresholds and business rules.
- Dashboard widgets and screen configuration.
- Automation templates.
- Project-specific analytics.

The core owns authentication, projects, devices, permissions, generic telemetry storage, commands, logs, health and shared UI components.

Atmos-specific thresholds and calculations belong in `backend/app/modules/atmos`, not in generic device or telemetry services.

Future modules should follow the same interface and should not add project-specific conditionals throughout the core.

---

# 16. API design

Use `/api/v1` and Pydantic schemas for all input/output.

## 16.1 Public endpoints

```text
GET  /api/v1/public/service-status
POST /api/v1/auth/login
POST /api/v1/auth/refresh
```

Only the minimal service-status and authentication endpoints are public. Registration should be disabled or invitation-controlled unless explicitly enabled by the super-admin.

## 16.2 Authentication and sessions

```text
GET    /api/v1/auth/me
POST   /api/v1/auth/logout
POST   /api/v1/auth/logout-all
GET    /api/v1/auth/sessions
DELETE /api/v1/auth/sessions/{session_id}
```

## 16.3 Users and access (admin)

```text
GET    /api/v1/admin/users
POST   /api/v1/admin/users
GET    /api/v1/admin/users/{user_id}
PATCH  /api/v1/admin/users/{user_id}
POST   /api/v1/admin/users/{user_id}/disable
POST   /api/v1/admin/users/{user_id}/sessions/revoke
GET    /api/v1/admin/projects/{project_id}/access
PUT    /api/v1/admin/projects/{project_id}/access/{user_id}
DELETE /api/v1/admin/projects/{project_id}/access/{user_id}
```

## 16.4 Projects and devices

```text
GET    /api/v1/projects
POST   /api/v1/projects
GET    /api/v1/projects/{project_id}
PATCH  /api/v1/projects/{project_id}
GET    /api/v1/projects/{project_id}/devices
POST   /api/v1/projects/{project_id}/devices
GET    /api/v1/devices/{device_id}
PATCH  /api/v1/devices/{device_id}
```

## 16.5 Telemetry and analytics

```text
POST /api/v1/devices/{device_id}/telemetry
GET  /api/v1/projects/{project_id}/telemetry/latest
GET  /api/v1/projects/{project_id}/telemetry/history
GET  /api/v1/projects/{project_id}/analytics/summary
```

## 16.6 Commands and automations

```text
POST /api/v1/devices/{device_id}/commands
GET  /api/v1/projects/{project_id}/commands
GET  /api/v1/commands/{command_id}
POST /api/v1/automations
GET  /api/v1/projects/{project_id}/automations
PATCH /api/v1/automations/{automation_id}
POST /api/v1/automations/{automation_id}/enable
POST /api/v1/automations/{automation_id}/disable
```

## 16.7 Logs, alerts and health

```text
GET    /api/v1/projects/{project_id}/logs
DELETE /api/v1/projects/{project_id}/logs/{log_id}
POST   /api/v1/projects/{project_id}/logs/bulk-delete
POST   /api/v1/projects/{project_id}/logs/clear
GET    /api/v1/alerts
POST   /api/v1/alerts/{alert_id}/acknowledge
GET    /api/v1/health/live
GET    /api/v1/health/ready
GET    /api/v1/health/summary
GET    /api/v1/admin/health/database
GET    /api/v1/admin/health/services
```

All list endpoints need pagination and validated filters. All project-scoped endpoints must enforce project access. Destructive endpoints require appropriate permissions, confirmation semantics and audit logging.

---

# 17. React Native application implementation

## 17.1 Mobile foundation

Set up:
- TypeScript.
- Navigation and authenticated route guards.
- Theme and reusable UI components.
- API client with access-token attachment.
- Refresh-token flow and secure storage.
- Global error handling.
- Network connectivity awareness.
- Loading, empty, offline and retry states.
- Push notification integration later.

## 17.2 Login and session screens

Screens:
- Login.
- Public service/database availability indicator.
- Session-expired screen or login redirect.
- Profile.
- Active sessions / sign out other devices (if enabled).

Never store refresh tokens in plain AsyncStorage. Do not embed API secrets in the mobile bundle.

## 17.3 Project and device screens

- Project list from `/auth/me` permissions and `/projects`.
- Project overview.
- Device list and device detail.
- Telemetry graphs.
- Alerts and history.
- Project logs with filters and permitted deletion controls.
- Controls shown only for supported capabilities and permissions.

## 17.4 Local-control screens

Local control should be a separate explicit mode:
- Discover/pair device.
- Select Wi-Fi or BLE connection.
- Show direct connection indicator.
- Render controller based on device capability.
- Implement dead-man controls and emergency stop.
- Do not write local joystick updates to remote command history.
- If local telemetry is independently configured to sync to the platform, store it as telemetry with its source clearly identified.

## 17.5 Remote-control screens

- Require authenticated user and `device.control.remote`.
- Display remote mode and device online state.
- Submit commands to FastAPI.
- Display pending until device acknowledgement.
- Display execution result and history.
- Handle expired, rejected, failed and offline outcomes.
- Require confirmation for hazardous or irreversible operations.

---

# 18. Admin web dashboard implementation

The admin console is required for super-admin tasks and platform-wide tracking.

## 18.1 Initial pages

1. Admin login.
2. Platform overview.
3. Users.
4. Roles and project access.
5. Projects.
6. Devices and credentials.
7. Database health.
8. Backend and worker health.
9. MQTT health.
10. Logs and audit.
11. Commands and automation history.
12. System settings.

## 18.2 Admin overview metrics

Display only metrics actually collected:
- Active users.
- Projects and registered devices.
- Online/offline/stale devices.
- Telemetry ingestion rate.
- Open alerts.
- Failed remote commands.
- API health and latency.
- Database status and check latency.
- Worker heartbeat.
- MQTT connection state.
- Storage/provider metrics when available.

## 18.3 Admin safety

- Protect all admin routes in the UI and backend.
- Require re-authentication for highly sensitive operations where appropriate.
- Confirm destructive actions.
- Audit access changes, user disablement, session revocation, credential changes and deletions.
- Never expose secrets in admin API responses.
- Avoid a generic database console or arbitrary database query interface.

---

# 19. Backend implementation plan

Build in the order below. Each phase has concrete tasks and an exit criterion.

## Phase 0 — Repository and development environment

Tasks:
- [ ] Create `eauto/` repository.
- [ ] Create backend, mobile, admin-web, docs and shared directories.
- [ ] Add `.gitignore`.
- [ ] Add root and backend `.env.example`.
- [ ] Create Python virtual environment.
- [ ] Pin compatible dependencies.
- [ ] Add formatting/linting configuration.
- [ ] Add pytest.
- [ ] Document local commands.

Exit criterion: clean clone can be configured and started using documented steps.

## Phase 1 — FastAPI foundation

Tasks:
- [ ] Create FastAPI application and lifespan.
- [ ] Add settings through environment variables.
- [ ] Add `/api/v1` router.
- [ ] Add structured logging and request IDs.
- [ ] Add standard error response format.
- [ ] Add CORS allowlist for local admin web.
- [ ] Add liveness and readiness endpoints.
- [ ] Add OpenAPI tags and API documentation.
- [ ] Add basic unit/API tests.

Exit criterion: FastAPI starts locally, exposes docs, and returns correct health status.

## Phase 2 — MongoDB integration and health

Tasks:
- [ ] Configure MongoDB Atlas URI via environment.
- [ ] Support local MongoDB URI optionally.
- [ ] Create async MongoDB client at application startup.
- [ ] Ping database during readiness check.
- [ ] Close client during shutdown.
- [ ] Create index initialization/migration routine.
- [ ] Add safe read/write health checks.
- [ ] Add timeout and degraded-state handling.
- [ ] Add database integration tests.
- [ ] Verify no URI or credentials appear in logs/API responses.

Exit criterion: local backend can connect to Atlas or local MongoDB; failed connection is reported safely.

## Phase 3 — Users, authentication and seven-day sessions

Tasks:
- [ ] Define user schema.
- [ ] Implement password hashing.
- [ ] Implement login and generic failure responses.
- [ ] Implement access-token generation.
- [ ] Implement opaque refresh-token generation and hashing.
- [ ] Implement session records.
- [ ] Enforce seven-day absolute expiry server-side.
- [ ] Implement refresh rotation and reuse detection.
- [ ] Implement logout/current-session revocation.
- [ ] Implement logout-all/session revocation.
- [ ] Add account disabled/locked checks.
- [ ] Add login rate limiting.
- [ ] Add first-super-admin bootstrap command.
- [ ] Add authentication and expiry tests.

Exit criterion: a user can log in, refresh securely within seven days, and must log in again after expiry or revocation.

## Phase 4 — Roles and project access

Tasks:
- [ ] Define platform roles.
- [ ] Define project permission keys.
- [ ] Create project access collection and indexes.
- [ ] Implement permission dependency/helper.
- [ ] Implement admin user management.
- [ ] Implement project access grant/revoke.
- [ ] Enforce access on every project endpoint.
- [ ] Close or re-authorise realtime connections after revocation.
- [ ] Add tests for viewer/operator/project admin/super-admin.

Exit criterion: users can access only explicitly assigned projects and permitted operations.

## Phase 5 — Projects and device registry

Tasks:
- [ ] Implement project CRUD.
- [ ] Implement module identifier and module metadata.
- [ ] Implement device CRUD and registration.
- [ ] Define device capability schema.
- [ ] Store firmware and connectivity metadata.
- [ ] Track last-seen and online/stale/offline states.
- [ ] Add device credential lifecycle design.
- [ ] Add tests for cross-project access isolation.

Exit criterion: admin can create projects and register devices with capabilities.

## Phase 6 — Telemetry foundation

Tasks:
- [ ] Define universal versioned telemetry envelope.
- [ ] Validate payload size, type, timestamp and schema version.
- [ ] Implement authenticated device ingestion.
- [ ] Store append-only telemetry.
- [ ] Update latest device state separately.
- [ ] Add duplicate message handling.
- [ ] Add history filters and pagination.
- [ ] Add telemetry tests and indexes.

Exit criterion: a test device can send readings and authorised users can retrieve history.

## Phase 7 — Logs, events and audit

Tasks:
- [ ] Define project log schema.
- [ ] Define audit log schema separately.
- [ ] Define system event schema.
- [ ] Add project-scoped log query.
- [ ] Add date/type/severity/device/actor filters.
- [ ] Add text search and pagination.
- [ ] Add selected-entry delete.
- [ ] Add clear-project-logs operation.
- [ ] Add soft-delete/retention strategy.
- [ ] Ensure telemetry, commands and audit records are not deleted by project-log clearing.
- [ ] Audit every destructive action.
- [ ] Add export endpoints.
- [ ] Add tests for permissions and deletion boundaries.

Exit criterion: authorised project users can filter logs and delete only allowed project logs without damaging other records.

## Phase 8 — Health and admin APIs

Tasks:
- [ ] Implement public generic service-status endpoint.
- [ ] Implement authenticated health summary.
- [ ] Implement admin database health.
- [ ] Implement backend/worker/MQTT health contracts.
- [ ] Implement safe read/write database probes.
- [ ] Add health result caching and rate limits.
- [ ] Add service heartbeat storage.
- [ ] Add health endpoint tests.

Exit criterion: login page can show generic service availability; super-admin can see detailed service health.

## Phase 9 — React Native mobile foundation

Tasks:
- [ ] Initialise React Native TypeScript project.
- [ ] Configure navigation.
- [ ] Build login screen.
- [ ] Add public service-status check.
- [ ] Add secure token storage.
- [ ] Implement login/refresh/logout.
- [ ] Implement seven-day session expiry handling.
- [ ] Add authenticated navigation guard.
- [ ] Build home and project list.
- [ ] Build device and telemetry views.
- [ ] Add API error/offline/loading states.
- [ ] Add tests for auth and navigation.

Exit criterion: a user can log in on a physical phone and see only their permitted projects.

## Phase 10 — Admin web foundation

Tasks:
- [ ] Initialise React + TypeScript + Vite.
- [ ] Add admin login.
- [ ] Add authenticated route guards.
- [ ] Add shared API client.
- [ ] Build admin overview.
- [ ] Build user and access management.
- [ ] Build project/device management.
- [ ] Build database/backend health tabs.
- [ ] Build logs/audit viewer.
- [ ] Add permission-based navigation.
- [ ] Add tests for admin access boundaries.

Exit criterion: super-admin can administer users, access, projects, devices and system health from the web console.

## Phase 11 — Device communication and commands

Tasks:
- [ ] Add device authentication.
- [ ] Add MQTT broker configuration.
- [ ] Add persistent MQTT worker.
- [ ] Add per-device topic ACLs.
- [ ] Implement command creation and validation.
- [ ] Implement command expiry and idempotency.
- [ ] Implement publish/retry handling.
- [ ] Implement acknowledgement processing.
- [ ] Add command state updates and realtime delivery.
- [ ] Add remote command logs and audit records.
- [ ] Define local-control pairing protocol separately.
- [ ] Add firmware-side safety contract.

Exit criterion: a test device receives an authorised remote command and returns an acknowledgement.

## Phase 12 — Automation and advanced operations

Tasks:
- [ ] Define safe automation schema.
- [ ] Implement rule validation.
- [ ] Implement worker-based rule evaluation.
- [ ] Add cooldown and hysteresis.
- [ ] Add dry-run mode.
- [ ] Add global disable switch.
- [ ] Add automation execution history.
- [ ] Add notifications and reports later.

Exit criterion: a simple rule can create an alert or issue a permitted, safe command with an auditable result.

## Phase 13 — Deployment and operational readiness

Tasks:
- [ ] Create production environment variables.
- [ ] Deploy database with restricted network access.
- [ ] Deploy API.
- [ ] Deploy worker and MQTT broker separately.
- [ ] Deploy admin web.
- [ ] Configure HTTPS and allowed origins.
- [ ] Configure mobile production API base URL.
- [ ] Configure backups and test restore.
- [ ] Configure monitoring and error reporting.
- [ ] Test session revocation and permissions in production.
- [ ] Verify no secrets are present in mobile/web bundles or logs.
- [ ] Document rollback and incident response.

Exit criterion: local and cloud deployments use the same codebase and pass the security and end-to-end test plan.

---

# 20. Local setup guide

The exact commands can vary by operating system. The following is the intended setup sequence.

## 20.1 Prerequisites

Install:
- Python 3.11 or a compatible supported version.
- Git.
- Node.js LTS.
- npm or pnpm.
- MongoDB Atlas account, or local MongoDB.
- Android Studio for Android emulator/device tooling if building React Native locally.
- A physical Android phone is recommended for later BLE and local-network testing.

## 20.2 Clone and create environment

```bash
git clone <your-eauto-repository-url>
cd eauto

python -m venv .venv
```

Activate the environment:

Windows PowerShell:
```powershell
.venv\Scripts\Activate.ps1
```

macOS/Linux:
```bash
source .venv/bin/activate
```

Install backend dependencies:

```bash
cd backend
pip install -r requirements.txt
```

## 20.3 Backend environment

Create `backend/.env` from `backend/.env.example`.

Example:

```dotenv
APP_NAME=EAuto
APP_ENV=development
DEBUG=true
API_V1_PREFIX=/api/v1

MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/<database>?retryWrites=true&w=majority
MONGODB_DATABASE=eauto_dev

JWT_SECRET=<generate-a-long-random-secret>
ACCESS_TOKEN_EXPIRE_MINUTES=15
SESSION_ABSOLUTE_DAYS=7

WEB_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
PUBLIC_STATUS_CACHE_SECONDS=15

MQTT_ENABLED=false
MQTT_BROKER_HOST=localhost
MQTT_BROKER_PORT=8883
MQTT_USERNAME=
MQTT_PASSWORD=
```

Rules:
- Replace placeholders locally.
- URL-encode special characters in MongoDB credentials.
- Add `.env` to `.gitignore`.
- Never commit real credentials.
- Never put database URI or JWT secret in React Native or admin-web environment variables.

## 20.4 Run backend

From the `backend/` directory:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Check:
- API root: `http://127.0.0.1:8000/`
- OpenAPI docs: `http://127.0.0.1:8000/docs`
- Liveness: `http://127.0.0.1:8000/api/v1/health/live`
- Readiness: `http://127.0.0.1:8000/api/v1/health/ready`
- Public status: `http://127.0.0.1:8000/api/v1/public/service-status`

## 20.5 Initialise first super-admin

Provide a CLI command, for example:

```bash
python -m app.cli create-superadmin
```

The command should prompt securely for email/username and password, hash the password, and create the first super-admin only if no super-admin exists. Do not expose an unauthenticated public endpoint that allows anyone to create an administrator.

## 20.6 Run admin web

From `admin-web/`:

```bash
npm install
npm run dev
```

Use a client-side API base URL such as `http://127.0.0.1:8000`. This URL is not a secret. The backend CORS allowlist must include the local admin origin.

## 20.7 Run React Native

From `mobile/`:

```bash
npm install
```

Start the selected React Native development workflow according to the project template. Configure the API base URL for the development machine.

Important:
- `localhost` inside a physical phone refers to the phone, not the development computer.
- Use the computer's LAN IP for a phone on the same network.
- Android emulator commonly uses a special host alias for the development computer; document the selected emulator configuration.
- Use HTTPS for production.
- Test local device control on a real phone; simulators may not support BLE hardware behaviour.

## 20.8 Optional local MQTT

When ESP32 remote messaging begins, run a local broker or use a managed test broker. Keep broker credentials and TLS configuration outside source control. Do not enable MQTT-dependent features until the worker and broker health checks are implemented.

---

# 21. Environment configuration reference

Use typed settings and validate required variables at startup.

Backend variables:
- `APP_NAME`
- `APP_ENV`
- `DEBUG`
- `API_V1_PREFIX`
- `MONGODB_URI`
- `MONGODB_DATABASE`
- `JWT_SECRET`
- `ACCESS_TOKEN_EXPIRE_MINUTES`
- `SESSION_ABSOLUTE_DAYS`
- `WEB_ORIGINS`
- `PUBLIC_STATUS_CACHE_SECONDS`
- `MQTT_ENABLED`
- `MQTT_BROKER_HOST`
- `MQTT_BROKER_PORT`
- `MQTT_USERNAME`
- `MQTT_PASSWORD`
- `LOG_LEVEL`

Worker variables may include:
- `WORKER_ENABLED`
- `WORKER_HEARTBEAT_INTERVAL`
- `MQTT_CLIENT_ID`
- `MQTT_TLS_ENABLED`

Mobile/admin client configuration may include:
- `API_BASE_URL`
- `APP_ENV`

Only public, non-secret client configuration may be bundled into a frontend. Never bundle database credentials, JWT signing secrets, MQTT broker passwords or device provisioning secrets.

---

# 22. Testing and acceptance strategy

## 22.1 Authentication and authorization tests

- [ ] Login succeeds for valid active user.
- [ ] Invalid credentials return generic error.
- [ ] Disabled user cannot log in or refresh.
- [ ] Access token expires as configured.
- [ ] Refresh rotates token.
- [ ] Refresh token reuse is rejected and session handled safely.
- [ ] Seven-day absolute expiry is enforced server-side.
- [ ] Logout revokes current session.
- [ ] Admin revocation blocks refresh.
- [ ] User cannot access unassigned project.
- [ ] Viewer cannot issue control command.
- [ ] Operator cannot access super-admin endpoints.
- [ ] Revoked project access blocks API and realtime access.

## 22.2 Database and health tests

- [ ] Correct MongoDB URI connects.
- [ ] Invalid URI produces safe degraded/unavailable result.
- [ ] Readiness fails if required database is unavailable.
- [ ] Public status response reveals no infrastructure secrets.
- [ ] Public status is rate-limited/cached.
- [ ] Admin database check tests ping/read/write safely.
- [ ] Health UI handles unknown and unavailable states.
- [ ] Missing Atlas provider metrics are labelled unavailable, not fabricated.

## 22.3 Logs and data-boundary tests

- [ ] Logs are scoped to project.
- [ ] Filters and pagination work.
- [ ] User cannot delete another project's logs.
- [ ] Log deletion writes an audit record.
- [ ] Clear project logs does not delete telemetry.
- [ ] Clear project logs does not delete audit logs.
- [ ] Local-control movement does not create remote command records.
- [ ] Remote command and acknowledgement are logged.
- [ ] Secrets are redacted.

## 22.4 Device and control tests

- [ ] Unsupported capability is rejected.
- [ ] Invalid actuator parameters are rejected.
- [ ] Expired command is not executed.
- [ ] Duplicate command ID is not executed twice.
- [ ] Command acknowledgement updates UI.
- [ ] Lost connection leads to safe stop for movement controls.
- [ ] Firmware enforces bounds even if backend validation is bypassed.
- [ ] Local control works without internet when local connectivity is available.

## 22.5 End-to-end acceptance paths

```text
LOGIN:
Mobile -> public service status -> login -> session -> permitted projects

ADMIN:
Admin web -> login -> user/access management -> project permission update

TELEMETRY:
Device/Gateway -> FastAPI -> MongoDB -> Mobile/Admin dashboard

REMOTE CONTROL:
Mobile -> FastAPI -> permission/capability validation -> command record
       -> MQTT -> device -> acknowledgement -> command status/log

LOCAL CONTROL:
Mobile -> local Wi-Fi/BLE -> device -> safe execution
       -> no central remote-command log

HEALTH:
Login screen -> generic public status
Admin -> authenticated database/backend/worker/broker diagnostics

LOGS:
Project -> filtered logs -> authorised delete -> audit record
       -> telemetry and audit history remain intact
```

---

# 23. Implementation priorities and release gates

Do not integrate Project Atmos until the following base platform gates pass.

## Gate A — Local backend foundation

- [ ] FastAPI runs locally.
- [ ] Environment configuration works.
- [ ] MongoDB connects.
- [ ] Liveness/readiness endpoints work.
- [ ] Index initialization works.
- [ ] Tests pass.

## Gate B — Secure identity and permissions

- [ ] Super-admin bootstrap works securely.
- [ ] Login/logout/refresh work.
- [ ] Seven-day absolute session expiry works.
- [ ] Secure mobile token storage is implemented.
- [ ] Roles and project grants work.
- [ ] Backend checks every protected route.

## Gate C — Admin and mobile shells

- [ ] React Native login and navigation work.
- [ ] Admin web login and navigation work.
- [ ] Login page service-status check works.
- [ ] Admin user/project/access management works.
- [ ] Project list is permission-filtered.

## Gate D — Platform operations

- [ ] Database health tab works.
- [ ] Backend/worker/broker health contracts exist.
- [ ] Project logs and filters work.
- [ ] Log deletion boundaries and audit records work.
- [ ] Telemetry and command data are separated from project logs.

## Gate E — Ready for first project module

- [ ] Project registry works.
- [ ] Device registry and capabilities work.
- [ ] Generic telemetry ingestion/history works.
- [ ] Realtime client recovery works.
- [ ] API contracts and module registration are documented.
- [ ] Test suite passes.

Only after Gate E should Project Atmos-specific schemas, thresholds, Arduino gateway integration and dashboard widgets be implemented.

---

# 24. Risks and design constraints

1. **MongoDB Atlas Free limitations:** free tiers have storage and operational limits. Monitor usage and design retention. Do not assume every provider metric is available.
2. **Vercel execution model:** do not run permanent workers or MQTT listeners in short-lived functions.
3. **Mobile local networking:** local Wi-Fi discovery and BLE permissions differ by operating system and must be tested on physical devices.
4. **Seven-day sessions:** enforce expiry on the server; secure token storage and revocation are mandatory.
5. **Public database status:** expose only a generic availability result, not internal database diagnostics.
6. **Project permissions:** enforce them in the backend on every request, not only in the UI.
7. **Log deletion:** separate project logs, telemetry, commands and audit records.
8. **Remote movement:** use command leases, dead-man controls, emergency stop and firmware-side safety.
9. **Realtime:** reconnecting clients must fetch current state through REST; WebSocket delivery alone is not durable.
10. **Secrets:** keep database, signing and broker secrets on trusted servers only.
11. **Backups:** verify restoration, not just backup creation.
12. **AI:** AI suggestions must pass normal permission, validation, command and safety flows.

---

# 25. Immediate build checklist

The first implementation sprint should be limited to:

- [ ] Create monorepo and folders.
- [ ] Configure FastAPI and typed settings.
- [ ] Connect MongoDB Atlas/local MongoDB.
- [ ] Add liveness, readiness and public service status.
- [ ] Add safe admin database health checks.
- [ ] Add first-super-admin CLI bootstrap.
- [ ] Implement users, password hashing and login.
- [ ] Implement per-device sessions with seven-day absolute expiry.
- [ ] Implement refresh rotation and revocation.
- [ ] Implement platform roles and project grants.
- [ ] Build React Native login and authenticated shell.
- [ ] Build React admin console login and shell.
- [ ] Add admin user and project-access management.
- [ ] Add automated tests for authentication, permissions and database failures.
- [ ] Document local startup and environment variables.

Do not start motor controls, MQTT automation, AI or Atmos-specific thresholds in this sprint.

---

# 26. Official documentation

Use current official documentation during implementation because library APIs and hosting limits can change.

- FastAPI: https://fastapi.tiangolo.com/
- Pydantic: https://docs.pydantic.dev/
- PyMongo Async: https://www.mongodb.com/docs/languages/python/pymongo-driver/current/
- MongoDB Atlas Free tier: https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/
- MongoDB Atlas Free limitations: https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/
- React Native: https://reactnative.dev/docs/getting-started
- React: https://react.dev/
- React Navigation: https://reactnavigation.org/
- Expo SecureStore: https://docs.expo.dev/versions/latest/sdk/securestore/
- MQTT: https://mqtt.org/
- Eclipse Mosquitto: https://mosquitto.org/documentation/
- Vercel Python runtime: https://vercel.com/docs/functions/runtimes/python
- Vercel function limits: https://vercel.com/docs/functions/limitations
- Vercel WebSockets: https://vercel.com/docs/functions/websockets

---

# 27. Product definition

**EAuto — Embedded Automation**

One platform. Multiple projects. One identity and permission system. Secure local and remote device control. Observable infrastructure. Project-level monitoring and logs. Reusable automation and intelligence.

**Build the EAuto foundation first. Integrate Project Atmos only after the foundation release gates pass.**
