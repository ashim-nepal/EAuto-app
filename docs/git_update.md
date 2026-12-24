# Git Update Flow — Task → Branch → Commit → Push → PR → Merge

> **Purpose:** one repeatable, automatable flow for every task.
> Work is never committed directly to `main`. Each task gets its **own unique
> branch**, the change-tracking doc is updated **before** pushing, the work is
> pushed, a **pull request** is opened on GitHub, and the merge happens **on
> GitHub**. This document is the specification to implement (manual steps
> first, then the `gh` script / VS Code task / CI described in §9).

Companion file: [`task-history.md`](./task-history.md) — the living record of
every task. It is updated on the task branch, before the commit/push.

Prompt entry point: [`git_workflow.md`](./git_workflow.md) — referencing it
(`@docs/git_workflow.md <task>`) runs this whole flow (track → gates →
commit → push → PR) and updates the tracking docs along the way.

---

## 1. Principles

1. **`main` is protected.** No direct commits, no direct pushes to `main`. All
   changes land through a pull request merged on GitHub.
2. **One task = one branch = one PR.** Branches are unique per task
   (date + task ID + slug), so parallel tasks never collide.
3. **Track before you push.** Before the first commit of a task, an entry is
   added to `docs/task-history.md` (see §5). The PR therefore always contains
   the history of what was done and how it was verified.
4. **Small, described commits.** Conventional Commits (§4), scoped per module.
5. **Secrets never enter git.** `.env`, tokens, keys stay untracked
   (`.gitignore` already covers them); check `git status` before staging.
6. **After merge, clean up.** Delete the head branch on GitHub (auto-delete)
   and sync local `main`. Never force-push shared branches.

## 2. Branch naming (unique per task)

Format:

```text
<type>/<YYYYMMDD>-<TASK-ID>-<slug>
```

| Part | Rule | Examples |
|---|---|---|
| `<type>` | `feat` new feature · `fix` bug fix · `docs` documentation only · `chore` tooling/setup · `refactor` restructure · `hotfix` urgent production fix | `feat`, `fix`, `docs` |
| `<YYYYMMDD>` | Date the task branch is created | `20261224` |
| `<TASK-ID>` | Next free ID from `docs/task-history.md` (`TASK-001`, `TASK-002`, …) | `TASK-014` |
| `<slug>` | Short lowercase kebab-case summary (2–5 words) | `mobile-expo-sdk58-upgrade` |

Full examples:

```text
feat/20261224-TASK-014-admin-premium-dashboard
fix/20261224-TASK-015-backend-superadmin-protection
docs/20261224-TASK-016-git-update-workflow
chore/20261224-TASK-017-vscode-tasks
```

Uniqueness pre-flight (branch + task ID must not already exist):

```powershell
git fetch origin
git branch --list "<type>/*<TASK-ID>*"          # local collision?
git ls-remote --heads origin "<type>/*<TASK-ID>*" # remote collision?
```

## 3. End-to-end automatic flow

```text
[Task completed in working tree]
        │
        ▼
1. Sync main ──► git fetch · checkout main · pull --ff-only
        │
        ▼
2. Create unique task branch (§2)
        │
        ▼
3. Update docs/task-history.md (§5)  ◄── BEFORE any commit/push
        │
        ▼
4. Run checks (§6) ──fix──► (loop until green)
        │ green
        ▼
5. Stage intended files only ──► git add (never `git add .` blindly)
        │
        ▼
6. Commit ──► Conventional Commit referencing TASK-ID (§4)
        │
        ▼
7. Push ──► git push -u origin <branch>
        │
        ▼
8. Open PR ──► gh pr create (template §7)  [+ auto checks from CI, §9]
        │
        ▼
9. Review on GitHub ──► request changes / approve
        │
        ▼
10. Merge on GitHub ──► Squash and merge (keeps main linear; §8)
        │
        ▼
11. Cleanup ──► GitHub auto-deletes head branch ·
                local: checkout main · pull --ff-only · branch -d <task-branch>
        │
        ▼
12. Mark task entry in task-history.md as MERGED (next task branch does this,
    or a small follow-up docs commit — never edit merged history silently)
```

## 4. Commit convention

[Conventional Commits](https://www.conventionalcommits.org):

```text
<type>(<scope>): <summary>            # ≤ 72 chars, imperative mood

<body: what changed and why, bullet list>

Refs: TASK-014
```

Scopes: `backend`, `mobile`, `admin-web`, `worker`, `device-gateway`, `docs`,
`repo` (root config/CI).

Examples:

```text
feat(mobile): upgrade Expo project to SDK 58 for Expo Go 58

- expo 52.1 -> 58.1 (react-native 0.88, react 19)
- remove deprecated top-level splash config (SDK 58 schema)

Refs: TASK-014
```

```text
fix(backend): forbid disabling or deleting super-admin accounts
Refs: TASK-015
```

One commit per logical change on the branch; a task branch may hold several
commits, which are squash-merged into one on `main`.

## 5. Tracking history (`docs/task-history.md`)

Updated on the task branch **before** committing/pushing, so the PR diff shows
exactly what was done. One entry per task, newest section appended at the end
of the file (the file is append-oriented; merged entries are never rewritten —
only the status line of the *current* task may be filled in when creating its
branch).

Seeding the next task ID: read the last `TASK-NNN` in the file and increment.

Entry template (copy into `task-history.md`):

```markdown
## TASK-0XX — <Title>
- **Date:** YYYY-MM-DD
- **Branch:** <type>/<YYYYMMDD>-TASK-0XX-<slug>
- **Type:** feat | fix | docs | chore | refactor | hotfix
- **Status:** in-progress → PR opened → merged (fill in as flow advances)
- **Scope:** backend · mobile · admin-web · worker · device-gateway · docs · repo
- **Changes:**
  - <bullet per meaningful change>
- **Files touched:** `<path>`, `<path>`
- **Verification:** <commands run + results, e.g. `pytest -q` 17 passed, `npm run build` OK>
- **Commit(s):** `<short-sha>` … (added after commit)
- **PR:** #<number> <url> (added after `gh pr create`)
```

Rules:

- The **Changes / Verification** bullets are written from the actual work done
  (diff + test output), never invented.
- If a push must be amended (new fixup on the same task), extend the same
  entry instead of adding a second one.
- Secrets, tokens, real IPs/passwords, and `.env` contents never appear here.

## 6. Pre-push checklist (gates — all must pass)

```text
[ ] On the correct, unique task branch (git branch --show-current)
[ ] docs/task-history.md entry added/updated for this task
[ ] git status — only intended files staged; no .env/secrets/node_modules/.venv
[ ] git diff --cached reviewed
[ ] Backend changes:  cd backend; .\.venv\Scripts\python.exe -m pytest -q
[ ] Mobile changes:   cd mobile;  npm run typecheck
[ ] Admin changes:    cd admin-web; npm run build
[ ] No leftover debug/process changes (ports closed, servers stopped)
```

## 7. Pull request (GitHub)

PR title = commit summary style: `<type>(<scope>): <summary> (TASK-0XX)`.

PR body template (also used as `.github/pull_request_template.md` when
implemented, §9):

```markdown
## What
<1–3 sentences>

## Task
TASK-0XX · branch `<branch>` · tracking entry in docs/task-history.md

## Changes
- ...

## Verification
- [ ] <checks run with results>

## Risk / follow-ups
- <anything reviewers should know, or "None">
```

Create with GitHub CLI (preferred once implemented):

```powershell
gh pr create --base main --head <branch> `
  --title "feat(mobile): premium icon UI (TASK-013)" `
  --body-file .github/pull_request_template.md
```

## 8. Merge & cleanup (on GitHub)

1. CI checks green (§9) and review approved.
2. **Squash and merge** on GitHub (one clean commit on `main` per task;
   commit message = PR title + `(#<pr>)`).
3. Enable **“Automatically delete head branches”** in repo settings so the
   remote task branch is removed on merge.
4. Locally:

   ```powershell
   git checkout main
   git pull --ff-only origin main
   git branch -d <task-branch>
   ```

5. The next task’s branch updates its `task-history.md` status line
   (`merged · PR #N · <merge-sha>`) for the previous task.

## 9. Implementation plan (how to automate this — phased)

### Phase 1 — Manual + GitHub CLI (day one, no new infra) · IMPLEMENTED ✅

- [ ] Enable branch protection on `main` (require PR, require status checks
      when CI exists, require linear history).
      *Pending until the first push creates `main` on GitHub, then:*
      `gh api -X PUT repos/{owner}/{repo}/branches/main/protection -F required_status_checks[strict]=true -F required_status_checks[contexts][]="Backend tests" -F required_status_checks[contexts][]="Mobile typecheck" -F required_status_checks[contexts][]="Admin build" -F enforce_admins=false -F required_pull_request_reviews[required_approving_review_count]=0 -F restrictions=null -F allow_force_pushes=false -F allow_deletions=false -F required_linear_history=true`
- [x] Enable *Automatically delete head branches* + *Allow squash merging*.
      Done via API (`delete_branch_on_merge=true`, squash-only:
      merge-commit/rebase disabled) for `ashim-nepal/EAuto-app`.
- [x] Add `docs/task-history.md` (seeded with history to date).
- [x] Add `.github/pull_request_template.md` (content from §7).
- [x] Follow §3 by hand; `gh pr create` from the terminal.

### Phase 2 — One-command task script (`scripts/git-task.ps1`) · IMPLEMENTED ✅

Implemented as `scripts/git-task.ps1` (+ helper `scripts/new-task-branch.ps1`
for branch creation/stub, reused by VS Code). `-DryRun` previews the plan;
`-Changes`, `-SkipGates`, `-SkipPR`, `-AllGates`, `-NonInteractive` supported.
Merge is never performed by the script.

A single PowerShell script implementing §3 end-to-end. Behaviour spec:

```powershell
# Usage (from repo root, working tree contains the finished task):
.\scripts\git-task.ps1 -Type feat -Slug "admin-premium-dashboard" -Scope admin-web `
                       -Title "Premium CRM dashboard redesign"
```

The script must:

1. Refuse to run on `main` or with a dirty tree it cannot explain.
2. `git fetch`; fast-forward local `main`; verify clean tree.
3. Read the last `TASK-NNN` in `docs/task-history.md`, increment, build and
   uniqueness-check the branch name (§2), create + switch to it.
4. Print the pre-filled `task-history.md` entry stub (editor opens it) and
   wait for the human to complete **Changes/Verification** (§5).
5. Run the §6 gates for the touched scopes (pytest / typecheck / build);
   abort on failure.
6. Show `git status` + `git diff --cached` after explicit-file staging;
   abort if any `.env`/secret/ignored path is staged.
7. Commit with the Conventional Commit built from `-Type/-Scope/-Title`
   and `Refs: TASK-NNN`.
8. `git push -u origin <branch>`, then `gh pr create` with the §7 template,
   printing the PR URL. **Stop there** — merging stays a human action on
   GitHub (§8).

### Phase 3 — VS Code integration · IMPLEMENTED ✅

`.vscode/tasks.json` includes `git: new task branch` (type/slug inputs →
`scripts/new-task-branch.ps1`), per-scope gate tasks (`backend: tests`,
`mobile: typecheck`, `admin-web: build`), and a combined gates task.

Add tasks to `.vscode/tasks.json` mirroring §6 gates and a
“Git: new task branch” prompt task (type + slug → creates the §2 branch).
No merge automation in the editor.

### Phase 4 — CI on pull requests (GitHub Actions) · IMPLEMENTED ✅ (workflow file)

Workflow `.github/workflows/ci.yml` is committed with the implementation
(jobs: `Backend tests`, `Mobile typecheck`, `Admin build`), triggered on
`pull_request` to `main` (and pushes to `main`):

- `backend`: Python 3.11 → `pip install -r backend/requirements-dev.txt` →
  `pytest backend/tests` (memory store, `APP_ENV=test`).
- `mobile`: Node LTS → `npm ci` → `npm run typecheck`.
- `admin-web`: Node LTS → `npm ci` → `npm run build`.

PRs cannot merge red. (Long-running processes — Metro, worker, MQTT — are
never part of CI.)

### Phase 5 — Optional extras (later)

- Auto-label PRs by branch-type prefix (`feat:`/`fix:`).
- Release notes generated from merged squash commits.
- Scheduled `main` freshness check alerting stale local clones.

## 10. Worked example

Task: *“Upgrade the mobile app to Expo SDK 58”* (already done historically;
shown as the pattern for the next task).

```powershell
git fetch origin
git checkout main; git pull --ff-only origin main

# Next free ID in docs/task-history.md is TASK-014
git checkout -b fix/20261224-TASK-014-mobile-expo-sdk58-upgrade

# 1) Add TASK-014 entry to docs/task-history.md (Changes + Verification)
# 2) Gates: cd mobile; npm run typecheck; npx expo-doctor  (20/20)
git add mobile/package.json mobile/package-lock.json mobile/app.json docs/task-history.md
git commit -m "fix(mobile): upgrade Expo project to SDK 58 for Expo Go 58" -m "Refs: TASK-014"
git push -u origin fix/20261224-TASK-014-mobile-expo-sdk58-upgrade
gh pr create --base main --title "fix(mobile): upgrade Expo project to SDK 58 (TASK-014)" --fill
# → review + Squash and merge on GitHub → auto-delete branch → local cleanup (§8)
```

## 11. Safety rules (hard stops)

- Never commit to `main` directly; never force-push `main` or shared branches.
- Never stage `.env`, `*.local`, credentials, `node_modules/`, `.venv/`, `dist/`.
- If the branch name or task ID already exists → stop, pick the next ID.
- If `git pull --ff-only` fails on `main` → stop and reconcile manually
  (do not reset --hard without understanding the divergence).
- Amending pushed commits is allowed only on your own unmerged task branch
  (`git commit --amend` / force-with-lease), never on others’ branches.
- Update `docs/task-history.md` **before** the push it describes — a PR
  without its tracking entry is incomplete.
