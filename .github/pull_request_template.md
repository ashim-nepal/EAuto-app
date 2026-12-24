## What

<1–3 sentences describing the change>

## Task

TASK-0XX · branch `<type>/<YYYYMMDD>-TASK-0XX-<slug>` · tracking entry in `docs/task-history.md`

## Changes

- <bullet per meaningful change>

## Verification

- [ ] Backend: `cd backend; .\.venv\Scripts\python.exe -m pytest -q` — <result>
- [ ] Mobile: `cd mobile; npm run typecheck` — <result>
- [ ] Admin: `cd admin-web; npm run build` — <result>
- [ ] No secrets staged (`.env`, keys, tokens); ports/processes cleaned up

## Risk / follow-ups

- <anything reviewers should know, or "None">

## Merge checklist (maintainer)

- [ ] CI green
- [ ] Squash and merge on GitHub
- [ ] Verify head branch auto-deleted, then locally: `git checkout main; git pull --ff-only; git branch -d <branch>`
