<#
.SYNOPSIS
  Creates a unique task branch per docs/git_update.md -2/-5 and appends the
  tracking-entry stub to docs/task-history.md.

.EXAMPLE
  .\scripts\new-task-branch.ps1 -Type feat -Slug "admin-premium-dashboard"
  .\scripts\new-task-branch.ps1 -Type fix -Slug "expo-sdk58-upgrade" -DryRun

.OUTPUTS
  BRANCH=<type>/<date>-TASK-NNN-<slug>
  TASK=TASK-NNN
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('feat', 'fix', 'docs', 'chore', 'refactor', 'hotfix')]
    [string]$Type,

    [Parameter(Mandatory = $true)]
    [string]$Slug,

    [switch]$DryRun,
    [switch]$NoEditor
)

$ErrorActionPreference = 'Continue'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot
$historyPath = Join-Path $repoRoot 'docs\task-history.md'

function Format-Slug([string]$value) {
    $clean = $value.ToLowerInvariant()
    $clean = $clean -replace '[^a-z0-9]+', '-'
    $clean = $clean.Trim('-')
    $clean = $clean -replace '-{2,}', '-'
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

$cleanSlug = Format-Slug $Slug
if (-not $cleanSlug) { throw "Slug '$Slug' has no usable characters." }

$taskId = Get-NextTaskId
$dateCompact = Get-Date -Format 'yyyyMMdd'
$dateLong = Get-Date -Format 'yyyy-MM-dd'
$branch = "$Type/$dateCompact-$taskId-$cleanSlug"

Write-Host "Planned branch : $branch"
Write-Host "Task ID        : $taskId"

# --- uniqueness pre-flight -------------------------------------------------
$localHit = git branch --list $branch
if ($localHit) { throw "Local branch '$branch' already exists. Pick a different slug." }
$hasOrigin = (git remote) -contains 'origin'
if ($hasOrigin) {
    $remoteHit = git ls-remote --heads origin $branch
    if ($remoteHit) { throw "Remote branch '$branch' already exists. Pick a different slug." }
}

$current = (git branch --show-current).Trim()
if ($current -ne 'main') {
    throw "You are on branch '$current'. Switch to main first: git checkout main"
}
$porcelain = git status --porcelain
$isDirty = [bool]$porcelain

if ($DryRun) {
    Write-Host "[DryRun] Would fetch + fast-forward main (only when clean), create branch, append tracking stub."
    if ($isDirty) {
        Write-Host "[DryRun] Working tree is dirty - uncommitted changes would be carried onto the new branch."
    }
    Write-Output "BRANCH=$branch"
    Write-Output "TASK=$taskId"
    exit 0
}

# --- sync main (clean trees only; unborn/empty repos are tolerated) -------
if ($hasOrigin) {
    git fetch origin 2>$null | Out-Null
}
$hasHead = $false
git rev-parse --verify HEAD 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { $hasHead = $true }
if (-not $isDirty -and $hasHead) {
    git pull --ff-only 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "git pull --ff-only failed on main. Reconcile manually (docs/git_update.md -11) - aborting."
    }
} elseif ($isDirty) {
    Write-Warning "Working tree has uncommitted changes; they will be carried onto branch '$branch'."
}

# --- create branch ----------------------------------------------------------
git checkout -b $branch
if ($LASTEXITCODE -ne 0) { throw "Failed to create branch '$branch'." }
Write-Host "Created branch: $branch"

# --- append tracking stub (before the trailing template comment) ----------
$stub = @"
---

## $taskId - TODO title
- **Date:** $dateLong
- **Branch:** $branch
- **Type:** $Type
- **Status:** in-progress
- **Scope:** TODO
- **Changes:**
  - TODO
- **Files touched:** TODO
- **Verification:** TODO
- **Commit(s):** -
- **PR:** -

"@
$lines = @(Get-Content -LiteralPath $historyPath)
$insertAt = $lines.Count
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match 'Copy the template') { $insertAt = $i; break }
}
$stubLines = @($stub -split "`r?`n")
$newLines = @()
if ($insertAt -gt 0) { $newLines += $lines[0..($insertAt - 1)] }
$newLines += $stubLines
if ($insertAt -lt $lines.Count) { $newLines += $lines[$insertAt..($lines.Count - 1)] }
Set-Content -LiteralPath $historyPath -Value $newLines -Encoding UTF8
Write-Host "Tracking stub appended to docs/task-history.md - complete Changes/Verification before committing (git_update.md -5)."

if (-not $NoEditor) {
    $code = Get-Command code -ErrorAction SilentlyContinue
    if ($code) { Start-Process -FilePath $code.Source -ArgumentList $historyPath }
}

Write-Output "BRANCH=$branch"
Write-Output "TASK=$taskId"
