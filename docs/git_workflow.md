# Git Workflow — Prompt Script (Commit · Push · Pull Request)

> **How to use:** attach/reference this file in your prompt, e.g.
> `@docs/git_workflow.md commit, push and create a PR for: <task description>`.
> The agent follows the prompt script in §2 exactly: it updates
> `docs/task-history.md` **and** `docs/git_update.md` (when the flow/tools
> themselves change), stages safely, commits with Conventional Commits,
> pushes a unique task branch, opens a **pull request on GitHub**, verifies
> CI, and reports the PR URL. **It never merges** — merging stays human.
>
> Full flow specification: [`git_update.md`](./git_update.md).
> Living task record: [`task-history.md`](./task-history.md).
> Automation: `scripts/git-task.ps1`, `scripts/new-task-branch.ps1`.

---

## 1. Usage — example prompts

```text
@docs/git_workflow.md commit, push and create a PR for: premium admin dashboard redesign
@docs/git_workflow.md fix the mobile login crash and open a PR (scope: mobile)
@docs/git_workflow.md commit and push only, no PR yet: backend super-admin protection
@docs/git_workflow.md dry-run only: show me the branch, commit and PR you would create for <task>
@docs/git_workflow.md check PR status and CI for the current task branch
```

Anything after the filename/instruction is the **task description**. If it is
missing, ask one clarifying question (what changed?) before acting.

---

## 2. THE PROMPT SCRIPT (agent: execute this verbatim)

```text
You are executing the EAuto git workflow defined in docs/git_workflow.md +
docs/git_update.md. Complete commit + push + pull request for the described
task. Do not merge anything.

INPUT: task description = "{{TASK_DESCRIPTION}}"

STEP 0 — LOAD CONTEXT (always, before touching git)
  1. Read docs/git_update.md (branch rules §2, commits §4, tracking §5,
     gates §6, PR §7, merge/cleanup §8, safety §11).
  2. Read docs/task-history.md. Determine the next TASK-ID
     (largest TASK-NNN + 1) and whether the described work already has an
     entry (if yes, reuse that ID/branch context; never duplicate entries).
  3. Inspect repo state: git branch --show-current · git status --short ·
     git remote -v · git log --oneline -3 (tolerate "no commits yet").

STEP 1 — CLASSIFY THE TASK
  - type: feat | fix | docs | chore | refactor | hotfix
    (bug fix -> fix; new capability -> feat; only .md -> docs;
     tooling/setup/CI -> chore; restructure without behaviour change -> refactor;
     urgent production fix -> hotfix)
  - scope: backend | mobile | admin-web | worker | device-gateway | docs | repo
    (derive from the files actually changed; if mixed, pick the dominant one
     and list the rest in the task-history entry)
  - slug: lowercase-kebab summary, 2-5 words, from the task description
  - branch: <type>/<YYYYMMDD>-<TASK-ID>-<slug>
    Confirm uniqueness: git branch --list "<branch>" and
    git ls-remote --heads origin "<branch>" must both be empty.
    Collision -> stop and report; never reuse a branch name.

STEP 2 — UPDATE THE TRACKING DOCS FIRST (before any commit/push)
  1. docs/task-history.md: append the entry for this TASK-ID (template in
     git_update.md §5) with REAL Changes bullets (from the actual diff),
     Files touched, Scope, Verification (commands you will run + results —
     fill results after STEP 3, before committing), Status: in-progress.
     Also bump the "Next free task ID" line.
  2. docs/git_update.md: update ONLY if this task changes the flow, scripts,
     CI, VS Code tasks, or branch/PR conventions — tick the implemented
     boxes / fix stale instructions so the doc stays truthful. If the flow
     itself is unchanged, leave git_update.md untouched (do not churn it).
  3. Secrets, tokens, real passwords/IPs, .env contents NEVER go into either
     doc.

STEP 3 — GATES (by scope; all must pass, fix-and-retry until green)
  - backend:    cd backend; .\.venv\Scripts\python.exe -m pytest -q
  - mobile:     cd mobile;  npm run typecheck
  - admin-web:  cd admin-web; npm run build
  - docs/repo/worker/device-gateway: no gate (state "no gate for scope").
  Record exact results (e.g. "pytest 17 passed") into the task-history
  Verification line BEFORE committing.
  Also confirm: no leftover servers/processes you started (close your ports),
  no debug litter in the diff.

STEP 4 — BRANCH + STAGE
  Preferred (automated): run the one-command script from the repo root —
    .\scripts\git-task.ps1 -Type <type> -Slug "<slug>" -Scope <scope> `
        -Title "<imperative title>" -Changes "<one-line summary>" -NonInteractive
  The script creates/reuses the unique branch, dedupes the tracking entry,
  runs gates, stages explicit paths, commits, pushes, and opens the PR.
  Only fall back to manual commands if the script is unavailable/fails:
    git checkout main · git pull --ff-only (clean trees only)
    git checkout -b <branch>
    # (documented hard-abort, see git_update.md §11)
  Staging rules (manual or script):
  - Show git status first; stage INTENDED files explicitly by path.
  - HARD ABORT if any staged path matches: .env, *.local, node_modules,
    .venv, dist, *.tsbuildinfo, credentials/tokens. Verify with:
    git diff --cached --name-only  (review every line)
  - Ignored-and-untracked paths are skipped (their deletion, if any, is
    already staged — do not force-add).

STEP 5 — COMMIT (Conventional Commits, git_update.md §4)
    <type>(<scope>): <imperative summary, <=72 chars>

    <body bullets>

    Refs: TASK-NNN
  One logical commit per change; branch history is squash-merged later.

STEP 6 — PUSH + PULL REQUEST (never merge)
  - git push -u origin <branch>
  - Bootstrap exception (repo has NO commits / no origin/main yet):
    first commit goes directly to main as the initial import, push main,
    enable protection, THEN create the task branch + PR as below.
  - gh pr create --base main --head <branch> \
      --title "<type>(<scope>): <summary> (TASK-NNN)" \
      --body-file .github/pull_request_template.md
    (fill the template's Task/Changes/Verification with this task's data;
     if a PR already exists for the branch, report it instead of duplicating)
  - STOP after PR creation. Merging is a human action on GitHub
    (squash and merge; head branch auto-deletes).

STEP 7 — VERIFY + REPORT (evidence, not claims)
  - gh pr view <branch> --json url,title,state,headRefName,baseRefName
  - gh pr checks <branch>  (wait briefly; report each check pass/fail/pending
    truthfully — if checks are still queued, say so, do not claim green)
  - Report to the user, concisely:
    branch · commit sha(s) · PR url + state · CI results ·
    files changed · tracking docs updated (task-history always;
    git_update.md only if flow changed) · exact next human step
    (review -> Squash and merge on GitHub -> local cleanup commands).

HARD STOPS (abort and report instead of proceeding):
  - Branch-name or TASK-ID collision; detached HEAD; unknown repo state.
  - Any secret/.env path would be staged.
  - Gates red after a reasonable fix loop, or push/PR rejected.
  - Being asked (in this prompt) to merge, force-push, or commit to main
    (post-bootstrap): refuse that part, explain git_update.md §8/§11,
    and stop after PR creation.
  - Never invent test results, PR numbers, URLs, or SHAs — only report
    values returned by the commands you actually ran.
```

---

## 3. What gets updated, when

| Document | When it is updated |
|---|---|
| `docs/task-history.md` | **Every task**, on its branch, before the commit/push that the entry describes (§5 of `git_update.md`). Status advances `in-progress → PR opened`; the *next* task marks it `merged · PR #N`. |
| `docs/git_update.md` | **Only when the flow itself changes** (new script, CI job, convention, status of a phase in §9). Routine commits/PRs never churn it. |
| `docs/git_workflow.md` (this file) | Only when the prompt script's behaviour should change. |

## 4. Modes

| Prompt mode | Behaviour |
|---|---|
| **Full flow** (default) | §2 steps 0–7: track → gates → branch → commit → push → PR → verify → report. |
| **Commit + push only** | Steps 0–6 with push/CI report; skip `gh pr create`, end with the exact manual PR command for the user. |
| **Dry-run** | Steps 0–1 + print the would-be branch name, TASK-ID, commit message, and PR title/body. Mutate nothing. |
| **Status check** | No mutations. Report current branch, dirty files, latest TASK-ID, open PR + CI state for the current task branch. |

## 5. Examples (input → derived values)

| Prompt fragment | type | scope | branch (example date) | commit subject |
|---|---|---|---|---|
| `premium admin dashboard redesign` | `feat` | `admin-web` | `feat/20261224-TASK-008-admin-premium-dashboard` | `feat(admin-web): premium CRM dashboard redesign` |
| `fix the mobile login crash` | `fix` | `mobile` | `fix/20261224-TASK-009-mobile-login-crash` | `fix(mobile): fix mobile login crash` |
| `update git workflow docs` | `docs` | `docs` | `docs/20261224-TASK-010-git-workflow-docs` | `docs(docs): add git workflow prompt script` |

## 6. Manual fallback (if `scripts/git-task.ps1` is unavailable)

```powershell
# From repo root, task already implemented in the working tree:
git fetch origin
git checkout main; git pull --ff-only origin main     # clean trees only
git checkout -b <type>/<YYYYMMDD>-TASK-NNN-<slug>      # §2 naming, collision-checked
# -> update docs/task-history.md (+ git_update.md if flow changed)   [§2 STEP 2]
# -> run §6 gates for the scope                                     [§2 STEP 3]
git status                                                    # review
git add <explicit paths>                                      # never blind `git add .`
git diff --cached --name-only                                 # secrets hard-stop check
git commit -m "<type>(<scope>): <summary>" -m "Refs: TASK-NNN"
git push -u origin <branch>
gh pr create --base main --head <branch> --title "<type>(<scope>): <summary> (TASK-NNN)" --fill
gh pr checks <branch>
# STOP: human reviews and squash-merges on GitHub (git_update.md §8).
```

## 7. After-merge cleanup (next task's prompt or manual)

```powershell
git checkout main
git pull --ff-only origin main
git branch -d <merged-task-branch>   # remote head branch auto-deleted on merge
```

The next `git_workflow.md` run also flips the previous task's entry in
`docs/task-history.md` to `merged · PR #N · <merge-sha>`.
