<#
.SYNOPSIS
  One-command task flow implementing docs/git_update.md (-3, Phase 2):
  unique task branch -> tracking entry -> gates -> stage -> commit -> push -> PR.
  Merging always stays a human action on GitHub (squash and merge).

.EXAMPLE
  # Interactive (opens the tracking entry in VS Code, then pauses):
  .\scripts\git-task.ps1 -Type feat -Slug "admin-premium-dashboard" -Scope admin-web -Title "Premium CRM dashboard redesign"

  # Non-interactive with inline tracking bullets:
  .\scripts\git-task.ps1 -Type fix -Slug "expo-sdk58-upgrade" -Scope mobile `
      -Title "Upgrade Expo project to SDK 58" -Changes "expo 58.1, RN 0.88, React 19" -SkipPR

  # Preview only:
  .\scripts\git-task.ps1 -Type docs -Slug "git-update-workflow" -Scope docs -Title "Git update workflow" -DryRun

.NOTES
  Refuses to run on main without creating a task branch, aborts if secrets are
  staged, and never merges. Printing the PR URL is the last step.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('feat', 'fix', 'docs', 'chore', 'refactor', 'hotfix')]
    [string]$Type,

    [Parameter(Mandatory = $true)]
    [string]$Slug,

    [Parameter(Mandatory = $true)]
    [ValidateSet('backend', 'mobile', 'admin-web', 'worker', 'device-gateway', 'docs', 'repo')]
    [string]$Scope,

    [Parameter(Mandatory = $true)]
    [string]$Title,

    [string[]]$Changes = @(),
    [switch]$AllGates,
    [switch]$SkipGates,
    [switch]$SkipPR,
    [switch]$NonInteractive,
    [switch]$DryRun
)

$ErrorActionPreference = 'Continue'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot
$historyPath = Join-Path $repoRoot 'docs\task-history.md'
$templatePath = Join-Path $repoRoot '.github\pull_request_template.md'

function Format-Slug([string]$value) {
    $clean = $value.ToLowerInvariant() -replace '[^a-z0-9]+', '-'
    $clean = $clean.Trim('-') -replace '-{2,}', '-'
    if ($clean.Length -gt 48) { $clean = $clean.Substring(0, 48).TrimEnd('-') }
    return $clean
}

function Get-NextTaskId {
    $content = Get-Content -LiteralPath $historyPath -Raw
    $max = 0
    foreach ($m in [regex]::Matches($content, 'TASK-(\d+)')) {
        $n = [int]$m.Groups[1].Value
        if ($n -gt $max) { $max = $n }
    }
    return ('TASK-{0:D3}' -f ($max + 1))
}

function Invoke-Gate([string]$Name, [string]$Dir, [string]$File, [string[]]$ArgList) {
    Write-Host "`n=== Gate: $Name ==="
    Push-Location -LiteralPath $Dir
    try {
        & $File @ArgList
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($code -ne 0) { throw "Gate '$Name' failed with exit code $code. Fix and re-run (git_update.md -6)." }
    Write-Host "Gate '$Name' passed."
}

$cleanSlug = Format-Slug $Slug
if (-not $cleanSlug) { throw "Slug '$Slug' has no usable characters." }
$subject = "$Type($Scope): $Title"
if ($subject.Length -gt 72) { Write-Warning "Commit subject is $($subject.Length) chars (>72): $subject" }

$current = (git branch --show-current).Trim()
$dateCompact = Get-Date -Format 'yyyyMMdd'

# --- Dry run: compute and print the plan, mutate nothing --------------------
if ($DryRun) {
    $taskIdPreview = Get-NextTaskId
    $branchPreview = "$Type/$dateCompact-$taskIdPreview-$cleanSlug"
    Write-Host "[DryRun] Current branch : $current"
    Write-Host "[DryRun] Task branch    : $branchPreview"
    Write-Host "[DryRun] Tracking       : append $taskIdPreview stub to docs/task-history.md"
    Write-Host "[DryRun] Gates          : scope=$Scope all=$AllGates skip=$SkipGates"
    Write-Host "[DryRun] Commit         : `"$subject`" + Refs: $taskIdPreview"
    Write-Host "[DryRun] Push + PR      : unless -SkipPR; merge stays manual on GitHub"
    exit 0
}

# --- 1. Branch phase ---------------------------------------------------------
$branch = $null
$taskId = $null
if ($current -match '^(feat|fix|docs|chore|refactor|hotfix)/') {
    $branch = $current
    if ($current -match '(TASK-\d+)') { $taskId = $Matches[1] }
    Write-Host "Reusing existing task branch: $branch"
} elseif ($current -eq 'main') {
    $nbScript = Join-Path $PSScriptRoot 'new-task-branch.ps1'
    Write-Host "Creating unique task branch via scripts/new-task-branch.ps1 ..."
    $nbOut = & $nbScript -Type $Type -Slug $Slug -NoEditor
    if ($LASTEXITCODE -ne 0) { throw "new-task-branch.ps1 failed." }
    foreach ($line in $nbOut) {
        if ($line -match '^BRANCH=(.+)$') { $branch = $Matches[1].Trim() }
        if ($line -match '^TASK=(.+)$') { $taskId = $Matches[1].Trim() }
    }
    if (-not $branch -or -not $taskId) { throw "Could not determine created branch/task from new-task-branch.ps1 output." }
} else {
    throw "On branch '$current', which is neither main nor a task branch. Switch to main (git checkout main) or onto your task branch, then re-run."
}
Write-Host "Branch: $branch  Task: $taskId"

# --- 2. Tracking entry --------------------------------------------------------
$historyRaw = Get-Content -LiteralPath $historyPath -Raw
if ($historyRaw -notmatch [regex]::Escape("## $taskId")) {
    $dateLong = Get-Date -Format 'yyyy-MM-dd'
    $stub = "`n---`n`n## $taskId - TODO title`n- **Date:** $dateLong`n- **Branch:** $branch`n- **Type:** $Type`n- **Status:** in-progress`n- **Scope:** $Scope`n- **Changes:**`n  - TODO`n- **Files touched:** TODO`n- **Verification:** TODO`n- **Commit(s):** -`n- **PR:** -`n"
    Add-Content -LiteralPath $historyPath -Value $stub -Encoding UTF8
    Write-Host "Tracking stub appended for $taskId."
}

if ($Changes.Count -gt 0 -or $Title) {
    $lines = @(Get-Content -LiteralPath $historyPath)
    $inTask = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match "^##\s+$([regex]::Escape($taskId))\b") {
            $inTask = $true
            if ($lines[$i] -match 'TODO') { $lines[$i] = "## $taskId - $Title" }
            continue
        }
        if ($inTask -and $lines[$i] -match '^##\s+TASK-') { $inTask = $false }
        if ($inTask -and $Changes.Count -gt 0 -and $lines[$i].Trim() -eq '- TODO') {
            $bullets = @($Changes | ForEach-Object { "  - $_" })
            $lines = @($lines[0..($i - 1)]) + $bullets + @($lines[($i + 1)..($lines.Count - 1)])
            break
        }
    }
    Set-Content -LiteralPath $historyPath -Value $lines -Encoding UTF8
}

if (-not $NonInteractive -and $Changes.Count -eq 0) {
    $codeCmd = Get-Command code -ErrorAction SilentlyContinue
    if ($codeCmd) { Start-Process -FilePath $codeCmd.Source -ArgumentList $historyPath }
    Write-Host "`nComplete the '$taskId' entry in docs/task-history.md (Changes / Verification), save, then press Enter to continue..."
    [void](Read-Host)
}

# --- 3. Gates -----------------------------------------------------------------
if (-not $SkipGates) {
    $runBackend = $AllGates -or ($Scope -eq 'backend')
    $runMobile = $AllGates -or ($Scope -eq 'mobile')
    $runAdmin = $AllGates -or ($Scope -eq 'admin-web')
    if ($runBackend) {
        $py = Join-Path $repoRoot 'backend\.venv\Scripts\python.exe'
        if (-not (Test-Path -LiteralPath $py)) { $py = 'python' }
        Invoke-Gate 'backend tests' (Join-Path $repoRoot 'backend') $py @('-m', 'pytest', '-q')
    }
    if ($runMobile) {
        Invoke-Gate 'mobile typecheck' (Join-Path $repoRoot 'mobile') 'npm' @('run', 'typecheck')
    }
    if ($runAdmin) {
        Invoke-Gate 'admin build' (Join-Path $repoRoot 'admin-web') 'npm' @('run', 'build')
    }
    if (-not ($runBackend -or $runMobile -or $runAdmin)) {
        Write-Host "No gates for scope '$Scope' (docs/repo/worker) - skipped."
    }
} else {
    Write-Warning "Gates skipped via -SkipGates."
}

# Refresh the tracking entry's Verification line with gate outcomes (best effort).
Write-Host "`n(Verification bullets in docs/task-history.md were written before gates; confirm they match the results above.)"

# --- 4. Stage (explicit paths, secrets hard-stop) ----------------------------
$porcelain = git status --porcelain
if (-not $porcelain) { throw "Nothing to commit - working tree is clean." }
$paths = @()
foreach ($line in $porcelain) {
    $p = $line.Substring(3).Trim()
    if ($p -match ' -> ') { $p = ($p -split ' -> ')[-1] }
    $paths += $p.Trim('"')
}
$forbidden = '(^|/)\.env(\.|$)|(^|/)node_modules/|(^|/)\.venv/|(^|/)dist/|\.env\.local$'
$bad = @($paths | Where-Object { $_ -match $forbidden })
if ($bad.Count -gt 0) {
    throw "Refusing to stage forbidden paths:`n  $($bad -join "`n  ")`nRemove/untrack them (see .gitignore) and re-run."
}
Write-Host "`nStaging $($paths.Count) changed path(s):"
$paths | ForEach-Object { Write-Host "  $_" }
# Stage explicit paths only. Ignored-and-untracked paths (e.g. a build
# artifact removed with `git rm --cached`) are skipped: their deletion is
# already staged and `git add` errors on such pathspecs.
$stagePaths = @()
foreach ($p in $paths) {
    git check-ignore -q -- $p 2>$null
    $isIgnored = ($LASTEXITCODE -eq 0)
    git ls-files --error-unmatch -- $p 2>$null | Out-Null
    $isTracked = ($LASTEXITCODE -eq 0)
    if ($isIgnored -and -not $isTracked) {
        Write-Host "Skipping ignored untracked path (nothing to stage): $p"
        continue
    }
    $stagePaths += $p
}
if ($stagePaths.Count -gt 0) {
    git add -A -- $stagePaths
    if ($LASTEXITCODE -ne 0) { throw "git add failed." }
}
git diff --cached --stat

# --- 5. Commit -----------------------------------------------------------------
git commit -m $subject -m "Refs: $taskId"
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
$sha = (git rev-parse --short HEAD).Trim()
Write-Host "Committed: $sha"

# --- 6. Push ---------------------------------------------------------------------
$hasOrigin = (git remote) -contains 'origin'
if (-not $hasOrigin) {
    Write-Warning "No 'origin' remote configured - skipping push/PR. Add a remote (git remote add origin <url>) and push manually: git push -u origin $branch"
    Write-Output "BRANCH=$branch"
    Write-Output "TASK=$taskId"
    Write-Output "COMMIT=$sha"
    exit 0
}
git push -u origin $branch
if ($LASTEXITCODE -ne 0) { throw "git push failed. Resolve and push manually: git push -u origin $branch" }
Write-Host "Pushed: $branch"

# --- 7. Pull request (never merges) ----------------------------------------------
if ($SkipPR) {
    Write-Host "-SkipPR set. Create it later with: gh pr create --base main --head $branch --title `"$subject ($taskId)`""
    Write-Output "BRANCH=$branch"
    Write-Output "TASK=$taskId"
    Write-Output "COMMIT=$sha"
    exit 0
}
$gh = Get-Command gh -ErrorAction SilentlyContinue
if (-not $gh) {
    Write-Warning "GitHub CLI (gh) not found. Create the PR manually on GitHub from branch $branch (template: .github/pull_request_template.md)."
    Write-Output "BRANCH=$branch"; Write-Output "TASK=$taskId"; Write-Output "COMMIT=$sha"
    exit 0
}
$existing = gh pr view $branch --json url --jq '.url' 2>$null
if ($existing) {
    Write-Host "PR already exists: $existing"
    Write-Output "BRANCH=$branch"; Write-Output "TASK=$taskId"; Write-Output "COMMIT=$sha"; Write-Output "PR=$existing"
    exit 0
}
$changeLines = if ($Changes.Count -gt 0) { ($Changes | ForEach-Object { "- $_" }) -join "`n" } else { "- See docs/task-history.md entry $taskId" }
$body = @"
## What

$Title

## Task

$taskId - branch ``$branch`` - tracking entry in docs/task-history.md

## Changes

$changeLines

## Verification

- [ ] Gates for scope '$Scope' run by scripts/git-task.ps1 - see task-history entry
- [ ] No secrets staged

## Risk / follow-ups

- None recorded; see docs/task-history.md $taskId entry.

## Merge checklist (maintainer)

- [ ] CI green
- [ ] Squash and merge on GitHub
- [ ] Verify head branch auto-deleted, then locally: git checkout main; git pull --ff-only; git branch -d $branch
"@
$bodyFile = Join-Path $env:TEMP "eauto-pr-$taskId.md"
Set-Content -LiteralPath $bodyFile -Value $body -Encoding UTF8
$prTitle = "$subject ($taskId)"
$prOut = gh pr create --base main --head $branch --title $prTitle --body-file $bodyFile
if ($LASTEXITCODE -ne 0) {
    Write-Warning "gh pr create failed. Branch is pushed - create the PR manually on GitHub (title: $prTitle)."
    Write-Output "BRANCH=$branch"; Write-Output "TASK=$taskId"; Write-Output "COMMIT=$sha"
    exit 0
}
Write-Host "PR created: $prOut"
Write-Output "BRANCH=$branch"
Write-Output "TASK=$taskId"
Write-Output "COMMIT=$sha"
Write-Output "PR=$prOut"
Write-Host "`nDone. Next (human, on GitHub): review -> Squash and merge -> verify auto-delete -> local cleanup (git_update.md -8)."
