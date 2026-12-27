# Task History â€” EAuto

Living record of every task, updated on its task branch **before** commit/push
(see [`git_update.md`](./git_update.md) Â§5). Newest entries are appended at the
end. Merged entries are historical record â€” do not rewrite them; only the
current task's entry may be filled in as its flow advances
(`in-progress â†’ PR opened â†’ merged`).

Next free task ID: **TASK-013**

---

## TASK-001 â€” Foundation scaffold (backend + Expo mobile + admin web)
- **Date:** 2026-12-24
- **Branch:** *(pre-flow; initial scaffold on local repo)*
- **Type:** feat
- **Status:** done (local)
- **Scope:** backend Â· mobile Â· admin-web Â· worker Â· device-gateway Â· shared Â· docs Â· repo
- **Changes:**
  - Monorepo per `EAuto_Master_README_v2.md` Â§6: FastAPI backend (auth/access, projects/devices, telemetry, commands, logs, alerts, automations, health/admin APIs), Expo Go mobile app, Vite admin console, worker + serial gateway stubs, shared API contracts, VS Code launch/tasks
  - MongoDB (Motor) store with in-memory dev fallback; Argon2id + JWT + rotating 7-day sessions; role/permission model with presets; demo seed (super-admin, demo operator, Project Atmos)
- **Files touched:** `backend/`, `mobile/`, `admin-web/`, `worker/`, `device-gateway/`, `shared/`, `docs/`, `.vscode/`, `README.md`
- **Verification:** `pytest` 11 passed; uvicorn smoke OK; mobile `tsc` clean + Expo export OK; admin `npm run build` OK
- **Commit(s):** â€”
- **PR:** â€”

## TASK-002 â€” Super-admin in MongoDB + triple-checked password change
- **Date:** 2026-12-24
- **Branch:** *(pre-flow; implemented locally in the same working session)*
- **Type:** feat
- **Status:** done (local, Atlas `eauto_dev` seeded)
- **Scope:** backend Â· mobile Â· admin-web
- **Changes:**
  - Super-admin seeded in Atlas with password `Superadmin@123`, `must_change_password=true` (via new `python -m app.cli ensure-superadmin`)
  - Strict password policy (â‰¥12 chars, upper/lower/digit/symbol) enforced server-side on create/change/reset
  - `POST /auth/change-password`: triple-checked (re-entered current match, hash re-verify, new-password confirm + policy + reuse check); other sessions revoked
  - `POST /admin/users/{id}/reset-password` (super-admin): temporary password + forced change; backend blocks all other routes with `403 password_change_required` while flagged
  - Forced/voluntary change-password UI in mobile + admin portal; fixed Mongo naive-vs-aware datetime 500s (store normalization)
- **Files touched:** `backend/app/core/security.py`, `backend/app/core/permissions.py` (unchanged ref), `backend/app/api/deps.py`, `backend/app/api/v1/endpoints/auth.py`, `backend/app/api/v1/endpoints/users.py`, `backend/app/services/auth_service.py`, `backend/app/services/seed.py`, `backend/app/cli.py`, `backend/app/schemas/*`, `mobile/src/features/auth/ChangePasswordScreen.tsx`, `mobile/src/app/App.tsxâ†’AppRoot.tsx`, `admin-web/src/features/auth/ChangePasswordPage.tsx`, `admin-web/src/components/ChangePasswordForm.tsx`, tests
- **Verification:** `pytest` 14 passed; live Atlas login + must-change block (`403`) + `/me` OK
- **Commit(s):** â€”
- **PR:** â€”

## TASK-003 â€” Expo Go fixes + SDK 58 upgrade + LAN reachability
- **Date:** 2026-12-24
- **Branch:** *(pre-flow; implemented locally)*
- **Type:** fix
- **Status:** done (local)
- **Scope:** mobile Â· backend (launcher) Â· docs
- **Changes:**
  - Diagnosed Expo Go failures: Windows Firewall Node block rules (user-applied Allow rules for 8000/8081), missing `SafeAreaProvider`, `src/app` Expo-Router root confusion (moved to `src/AppRoot.tsx`)
  - Upgraded Expo 52 â†’ **SDK 58** (expo 58.1.5, RN 0.88.2, React 19.3, TS 6) to match installed Expo Go 58; removed deprecated top-level `splash` config
  - Mobile API URL now self-heals: derived from Metro `hostUri` when it is a private LAN IP (`mobile/src/config.ts`); backend launcher `backend/run.ps1` always binds `0.0.0.0` (phone reachability)
- **Files touched:** `mobile/package.json`, `mobile/package-lock.json`, `mobile/app.json`, `mobile/src/config.ts`, `mobile/src/AppRoot.tsx`, `backend/run.ps1`, `README.md`
- **Verification:** `npx expo install --check` up to date; `expo-doctor` 20/20; `tsc` clean; Expo export OK; Metro manifest + backend public-status reachable via LAN IP `192.168.1.85`
- **Commit(s):** â€”
- **PR:** â€”

## TASK-004 â€” Super-admin protection, delete user, premium UI (admin + mobile)
- **Date:** 2026-12-24
- **Branch:** *(pre-flow; implemented locally)*
- **Type:** feat
- **Status:** done (local)
- **Scope:** backend Â· admin-web Â· mobile
- **Changes:**
  - Backend: super-admin accounts cannot be disabled, demoted, or deleted (`403 protected_super_admin`); new super-admin-only `DELETE /admin/users/{id}` cascading sessions + project-access removal, audited
  - Admin console premium redesign: design system (Inter/Sora, glass gradient theme), inline SVG icon set, icon sidebar + sticky topbar (live API status, avatar identity), gradient hero overview with KPI icon cards, split-screen login, protected badges + two-step delete confirmation in Users
  - Mobile premium UI: `@expo/vector-icons` + `expo-linear-gradient` (Expo Go-bundled fonts) â€” icon tab bar, gradient headers, stat tiles, avatar, icon fields/tiles across login/home/projects/devices/alerts/profile/change-password
- **Files touched:** `backend/app/api/v1/endpoints/users.py`, `admin-web/src/index.css`, `admin-web/src/components/icons.tsx`, `admin-web/src/layouts/AdminLayout.tsx`, `admin-web/src/features/overview/OverviewPage.tsx`, `admin-web/src/features/auth/LoginPage.tsx`, `admin-web/src/features/users/UsersPage.tsx`, `admin-web/src/services/api.ts`, `mobile/package.json`, `mobile/src/components/ui.tsx`, `mobile/src/AppRoot.tsx`, `mobile/src/features/**`, tests
- **Verification:** `pytest` 17 passed; admin `npm run build` OK; mobile `tsc` clean + SDK 58 export OK (706 modules, icon fonts bundled)
- **Commit(s):** â€”
- **PR:** â€”

---

## TASK-005 â€” Implement git_update.md automation (branch/PR flow)
- **Date:** 2026-12-24
- **Branch:** *(pre-flow; implementation landed locally, first PR to be opened with this flow)*
- **Type:** chore
- **Status:** done (local)
- **Scope:** repo Â· docs
- **Changes:**
  - `.github/pull_request_template.md` (Â§7 template)
  - `scripts/git-task.ps1`: unique task branch (via helper) â†’ tracking entry (stub auto-appended, `-Changes` bullets injected, editor pause unless `-NonInteractive`) â†’ scope gates (pytest/typecheck/build) â†’ secret-path stage abort â†’ Conventional Commit (`Refs: TASK-NNN`) â†’ push â†’ `gh pr create`; never merges; `-DryRun` plan mode
  - `scripts/new-task-branch.ps1`: next-ID discovery from this file, slug sanitising, local/remote collision checks, main fast-forward (clean trees), branch creation, stub insertion before the template comment
  - `.vscode/tasks.json`: `git: new task branch` (type/slug inputs), combined gate tasks, mobile typecheck + admin build tasks
  - `.github/workflows/ci.yml`: PR/push-to-main CI â€” Backend tests (pytest, memory store), Mobile typecheck, Admin build
  - GitHub repo settings via API: squash-only merging + auto-delete head branches on merge (`ashim-nepal/EAuto-app`); branch protection pending until first `main` push creates the branch (exact `gh api` command recorded in git_update.md Phase 1)
  - `docs/git_update.md` Â§9 updated with implementation status
- **Files touched:** `.github/pull_request_template.md`, `.github/workflows/ci.yml`, `scripts/git-task.ps1`, `scripts/new-task-branch.ps1`, `.vscode/tasks.json`, `docs/git_update.md`, `docs/task-history.md`
- **Verification:** both scripts `-DryRun` OK (see session log); `tasks.json` parses as JSON; `ci.yml` parses as YAML; repo settings confirmed via `gh api`
- **Commit(s):** â€”
- **PR:** â€” (first PR to be opened using this flow)

---

---

## TASK-007 - Ignore TS build info and record bootstrap
- **Date:** 2026-12-24
- **Branch:** chore/20261224-TASK-007-first-pr-bootstrap
- **Type:** chore
- **Status:** merged · PR #1 · 43dcbf8
- **Scope:** repo · docs
- **Changes:**
  - Ignore *.tsbuildinfo and untrack admin-web/tsconfig.tsbuildinfo (build artifact)
  - Record bootstrap: initial main commit 973c5cb pushed, branch protection enabled, first PR created via scripts/git-task.ps1
  - Fix scripts/git-task.ps1 staging for ignored-and-untracked paths (deletion already staged)
- **Files touched:** `.gitignore`, `admin-web/tsconfig.tsbuildinfo` (deleted), `docs/task-history.md`, `scripts/git-task.ps1`
- **Verification:** scripts DryRun OK; real run created branch `chore/20261224-TASK-007-first-pr-bootstrap`, commit `6afad65`, PR #1; CI pending on PR (Backend tests / Mobile typecheck / Admin build)
- **Commit(s):** `6afad65` + this completion commit
- **PR:** #1 https://github.com/ashim-nepal/EAuto-app/pull/1

---

## TASK-009 - Add git workflow prompt script
- **Date:** 2026-12-24
- **Branch:** docs/20261224-TASK-009-git-workflow-prompt
- **Type:** docs
- **Status:** PR opened
- **Scope:** docs
- **Changes:**
  - Add docs/git_workflow.md prompt script so referencing it runs the full track-gates-commit-push-PR flow; link it from docs/git_update.md header
- **Files touched:** `docs/git_workflow.md` (new), `docs/git_update.md`, `docs/task-history.md`
- **Verification:** executed via scripts/git-task.ps1 (docs scope: no gates); commit `5b781bc`, PR #2; CI green — Backend tests pass, Mobile typecheck pass, Admin build pass. Also synced merged PR #1 (43dcbf8) into main before branching.
- **Commit(s):** `5b781bc` + this completion commit
- **PR:** #2 https://github.com/ashim-nepal/EAuto-app/pull/2

<!-- Copy the template from git_update.md §5 for the next task (TASK-011). -->

## TASK-010 - Project Atmos rollup, status-change logs/alerts, gateway COM3, admin/mobile telemetry
- **Date:** 2026-12-24
- **Branch:** feat/20261224-TASK-010-atmos-telemetry
- **Type:** feat
- **Status:** in-progress (PR pending)
- **Scope:** backend (atmos module, rollup service, telemetry endpoints, worker loop) · device-gateway · admin-web · mobile · docs
- **Changes:**
  - `backend/app/modules/atmos`: payload normalisation (`temperature` -> `temperature_c`, `humidity` -> `relative_humidity_pct`), threshold merging (defaults 30/35 °C, 70/80 %), status evaluation from `sensor_ok` + thresholds, hour bucketing helpers
  - Telemetry ingest (`POST /api/v1/devices/{device_id}/telemetry`, X-Device-Key or user bearer): duplicate `message_id` short-circuit, device_states tracking, status-change-only project logs (`atmos.status`) and alerts (warning/critical/sensor_error), device `last_seen_at`/status update
  - New endpoints: `GET /projects/{project_id}/telemetry/latest`, `.../telemetry/hourly`, `.../telemetry/export` (csv/json, hourly|raw), `POST /projects/{project_id}/telemetry/rollup`, `GET /projects/{project_id}/analytics/summary`; permissions telemetry.view / telemetry.export
  - Storage policy: hourly averages into `telemetry_hourly` (id `<device>:<YYYYMMDDTHH>`); raw rows pruned after `TELEMETRY_RAW_RETENTION_HOURS` (default 24, added to Settings + `.env.example`); worker rollup loop (`WORKER_ROLLUP_INTERVAL_SECONDS`)
  - Store: `telemetry_hourly` collection + index registration (store.py, models)
  - Gateway `device-gateway/serial_gateway.py`: default port COM3 (env `EAUTO_SERIAL_PORT`), newline-delimited JSON parse (object or array), X-Device-Key forward, pyserial required
  - Admin: new Telemetry & Atmos page (`/telemetry`) with latest states, hourly rollups, alerts, export buttons (csv/json × hourly/raw) and manual rollup trigger; api client gained fetchLatestTelemetry/fetchHourlyTelemetry/fetchAlerts/acknowledgeAlert/downloadTelemetry
  - Mobile: Telemetry screen shows latest Atmos states, hourly rollups, sensor-error KPI; CSV/JSON downloads (hourly + raw) save to the app document directory via expo-file-system/legacy; api client gained fetchLatestTelemetry/fetchHourlyTelemetry/fetchTelemetryExport
  - Docs: `docs/project-modules/atmos.md` runtime behaviour + endpoints; `.env.example` retention setting
- **Files touched:** `backend/app/modules/atmos/__init__.py`, `backend/app/services/telemetry_rollup.py` (new), `backend/app/api/v1/endpoints/telemetry.py`, `backend/app/core/config.py`, `backend/app/infrastructure/database/store.py`, `backend/app/models/__init__.py`, `worker/main.py`, `device-gateway/serial_gateway.py`, `backend/.env`, `backend/.env.example`, `backend/tests/api/test_atmos.py` (new), `admin-web/src/features/telemetry/TelemetryPage.tsx` (new), `admin-web/src/services/api.ts`, `admin-web/src/types/index.ts`, `admin-web/src/app/App.tsx`, `admin-web/src/layouts/AdminLayout.tsx`, `mobile/src/features/telemetry/TelemetryScreen.tsx`, `mobile/src/services/api.ts`, `mobile/src/types/index.ts`, `docs/project-modules/atmos.md`, `docs/task-history.md`
- **Verification:** pytest 21 passed (17 pre-existing + 4 new atmos tests); mobile `npx tsc --noEmit` clean; admin `npx tsc -b` + `npx vite build` OK; COM3 verified present (USB-SERIAL CH340)
- **Commit(s):** `f2ff759` + this completion commit
- **PR:** #3 https://github.com/ashim-nepal/EAuto-app/pull/3

<!-- Copy the template from git_update.md §5 for the next task (TASK-012). -->

## TASK-011 - Fix Atmos COM3 gateway autosave (9600 baud, config file, retry queue, worker Mongo settings)
- **Date:** 2026-12-27
- **Branch:** fix/20261227-TASK-011-atmos-gateway-autosave
- **Type:** fix
- **Status:** in-progress (PR pending)
- **Scope:** device-gateway · backend config · docs
- **Changes:**
  - Root causes of "no serial data received": gateway defaulted to 115200 baud (firmware is 9600), no gateway process was running with device credentials, Arduino IDE Serial Monitor held COM3 exclusively, and the worker launched from repo root silently fell back to the in-memory store (cwd-relative .env)
  - `device-gateway/serial_gateway.py`: default baud 9600; config from env vars or `device-gateway/.env`; chunk-buffered line parsing (no split-line loss); in-memory retry queue for failed uploads; backend reachability check and HTTP error bodies in logs; port-locked hint with backoff recovery
  - `device-gateway/run-gateway.ps1` launcher + `device-gateway/.env.example`; real key rotated for seeded device `device-atmos-001` in MongoDB (`api_key_hash`) and stored only in gitignored `device-gateway/.env`; device record corrected to Arduino Uno / usb_serial
  - `backend/app/core/config.py`: `env_file` resolved relative to the backend package, so API/worker/CLIs load `backend/.env` from any working directory (missing file still tolerated for CI)
  - Docs: Atmos runbook device-ingest section updated (9600 baud, config, launcher, Serial Monitor warning)
- **Files touched:** `device-gateway/serial_gateway.py`, `device-gateway/run-gateway.ps1` (new), `device-gateway/.env.example` (new), `backend/app/core/config.py`, `docs/project-modules/atmos.md`, `docs/task-history.md`
- **Verification:** live on this machine — COM3 probed at multiple bauds (only 9600 yields clean JSON); gateway running and posting 201s; Mongo `eauto_dev` telemetry rows growing (1993 at check time), latest payload canonical (`temperature_c`), device_states tracked, zero spurious logs/alerts on steady readings; worker on MongoDB store averaged 1 completed hour into `telemetry_hourly`
- **Commit(s):** `664d5c0` + this completion commit
- **PR:** #5 https://github.com/ashim-nepal/EAuto-app/pull/5

<!-- Copy the template from git_update.md §5 for the next task (TASK-013). -->

## TASK-012 - Atmos storage ladder (15s/10min/hourly/6-hourly), live status + graphs in admin/mobile, Atmos log controls
- **Date:** 2026-12-27
- **Branch:** fix/20261227-TASK-011-atmos-gateway-autosave (continued; PR #4)
- **Type:** feat
- **Status:** PR opened (#5)
- **Scope:** backend (ingest throttle, rollup ladder, series/tier endpoints, live fields) · admin-web · mobile · docs
- **Changes:**
  - Ingest throttle: at most 1 stored raw record per device per 15s (`TELEMETRY_KEEP_INTERVAL_SECONDS`), status transitions always stored; device `last_seen_at` and status-change logs/alerts still run on every reading
  - Rollup ladder (`services/telemetry_rollup.py` rewritten): 15s raw -> 10-min averages (raw deleted) -> hourly averages (10-min deleted) -> 6-hour averages, 4 records/day kept (hourly deleted). New `telemetry_10min` + `telemetry_6hourly` collections/indexes
  - Endpoints: `GET telemetry/tenmin`, `telemetry/sixhourly`, unified `telemetry/series` (auto tier by span with coarser fallback); export granularities tenmin/6hourly; `telemetry/latest` gains `is_live` (60s), `sensor_active`, `age_seconds`, `device_status`
  - Mobile: live sensor status card (LIVE/OFFLINE, ACTIVE/INACTIVE, age) with manual refresh + 15s auto-poll; react-native-svg `LineChart` with threshold lines; range filters 30m-30D and temperature/humidity toggle; hourly + 6-hourly tables; `fetchTelemetrySeries`/`fetchSixHourlyTelemetry` client
  - Admin: Telemetry page gains auto-refresh toggle (15s), LIVE/sensor columns, SVG line graph with range/field filters and threshold lines, 6-hourly table, Atmos status-log table with two-step delete and clear-all controls (backend `logs.delete`, super-admin bypass, audited)
  - Docs: Atmos runbook storage ladder, endpoints, UI and verification updated
- **Files touched:** `backend/app/api/v1/endpoints/telemetry.py`, `backend/app/services/telemetry_rollup.py`, `backend/app/core/config.py`, `backend/app/infrastructure/database/store.py`, `backend/app/models/__init__.py`, `backend/tests/api/test_atmos.py`, `mobile/src/features/telemetry/TelemetryScreen.tsx`, `mobile/src/components/ui.tsx`, `mobile/src/services/api.ts`, `mobile/src/types/index.ts`, `mobile/package.json`, `mobile/package-lock.json`, `mobile/app.json`, `admin-web/src/features/telemetry/TelemetryPage.tsx`, `admin-web/src/services/api.ts`, `admin-web/src/types/index.ts`, `docs/project-modules/atmos.md`, `docs/task-history.md`
- **Verification:** backend pytest 22 passed (atmos tests updated for throttle + ladder + series); live worker restarted on ladder code
- **Commit(s):** `fe0c88e` + this completion commit
- **PR:** #5 https://github.com/ashim-nepal/EAuto-app/pull/5
