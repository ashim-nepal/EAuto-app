# Task History â€” EAuto

Living record of every task, updated on its task branch **before** commit/push
(see [`git_update.md`](./git_update.md) Â§5). Newest entries are appended at the
end. Merged entries are historical record â€” do not rewrite them; only the
current task's entry may be filled in as its flow advances
(`in-progress â†’ PR opened â†’ merged`).

Next free task ID: **TASK-010**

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

<!-- Copy the template from git_update.md §5 for the next task (TASK-010). -->
