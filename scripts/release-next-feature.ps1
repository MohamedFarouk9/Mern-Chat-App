<#
.SYNOPSIS
    Releases one stacked PulseMesh feature branch per day to GitHub (PR workflow or direct master push).

.DESCRIPTION
    Manages the ordered 8-branch stacked release queue above origin/master:
      1. feat/01-frontend-core-resilience
      2. refactor/02-frontend-srp-and-dry
      3. feat/03-discord-guilds-and-live-stage
      4. feat/04-frontend-polish-and-tests
      5. docs/05-architecture-guides-and-qa
      6. feat/06-phase3-phase4-realtime-and-livekit
      7. feat/07-phase6-forum-zset-and-widget-sdk
      8. feat/08-phase7-multi-node-nginx-chaos-and-showcase

.PARAMETER Status
    Prints the live queue status of every stacked branch relative to origin/master and origin/<branch>.

.PARAMETER Mode
    'pr' (default): pushes the next queued branch to origin and outputs a GitHub Pull Request link.
    'direct': pushes the next queued branch directly to origin/master (fast-forward) and moves local master.

.PARAMETER SyncAfterMerge
    Fetches origin/master, fast-forwards local master, and runs 'git rebase --update-refs origin/master'
    from the stack tip so all remaining stacked branches slide cleanly onto the newly merged master.

.PARAMETER RefreshTimestamp
    Optional: amends the target branch HEAD commit (--no-edit --reset-author) right before pushing
    and updates upper stacked branch pointers so commit dates align with your daily push schedule.

.PARAMETER DryRun
    Prints the exact Git commands without modifying refs or pushing to origin.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1 -Status

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1 -SyncAfterMerge
#>
[CmdletBinding()]
param(
    [switch]$Status,
    [ValidateSet('pr', 'direct')]
    [string]$Mode = 'pr',
    [switch]$SyncAfterMerge,
    [switch]$RefreshTimestamp,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot

try {
    $StackBranches = @(
        'feat/01-frontend-core-resilience',
        'refactor/02-frontend-srp-and-dry',
        'feat/03-discord-guilds-and-live-stage',
        'feat/04-frontend-polish-and-tests',
        'docs/05-architecture-guides-and-qa',
        'feat/06-phase3-phase4-realtime-and-livekit',
        'feat/07-phase6-forum-zset-and-widget-sdk',
        'feat/08-phase7-multi-node-nginx-chaos-and-showcase'
    )

    $GitHubCompareBase = 'https://github.com/MohamedFarouk9/Mern-Chat-App/compare/master...'

    function Test-LocalBranchExists {
        param([string]$BranchName)
        git show-ref --verify --quiet "refs/heads/$BranchName"
        return ($LASTEXITCODE -eq 0)
    }

    function Test-RemoteBranchExists {
        param([string]$BranchName)
        git show-ref --verify --quiet "refs/remotes/origin/$BranchName"
        return ($LASTEXITCODE -eq 0)
    }

    function Test-MergedIntoOriginMaster {
        param([string]$BranchName)
        git merge-base --is-ancestor "refs/heads/$BranchName" "refs/remotes/origin/master"
        return ($LASTEXITCODE -eq 0)
    }

    function Get-QueueSnapshot {
        $rows = @()
        foreach ($branch in $StackBranches) {
            if (-not (Test-LocalBranchExists $branch)) {
                $rows += [PSCustomObject]@{ Branch = $branch; State = 'MISSING_LOCAL'; SHA = '-' }
                continue
            }
            $sha = (git rev-parse --short "refs/heads/$branch").Trim()
            if (Test-MergedIntoOriginMaster $branch) {
                $rows += [PSCustomObject]@{ Branch = $branch; State = 'MERGED_IN_ORIGIN_MASTER'; SHA = $sha }
            } elseif (Test-RemoteBranchExists $branch) {
                $rows += [PSCustomObject]@{ Branch = $branch; State = 'PR_PUSHED_ON_ORIGIN'; SHA = $sha }
            } else {
                $rows += [PSCustomObject]@{ Branch = $branch; State = 'QUEUED_LOCAL'; SHA = $sha }
            }
        }
        return $rows
    }

    if ($SyncAfterMerge) {
        $tipBranch = $StackBranches[-1]
        if ($DryRun) {
            Write-Host "[DRY-RUN] git fetch origin --prune"
            Write-Host "[DRY-RUN] git checkout master; git merge --ff-only origin/master"
            Write-Host "[DRY-RUN] git checkout $tipBranch; git rebase --update-refs origin/master"
            return
        }

        $dirty = git status --porcelain
        if ($dirty) {
            throw "Working tree has uncommitted changes. Commit or stash before -SyncAfterMerge."
        }

        Write-Host "Fetching latest origin state..." -ForegroundColor Cyan
        git fetch origin --prune
        if ($LASTEXITCODE -ne 0) { throw "git fetch failed." }

        Write-Host "Fast-forwarding local master to origin/master..." -ForegroundColor Cyan
        git checkout master
        if ($LASTEXITCODE -ne 0) { throw "Failed to checkout master." }
        git merge --ff-only origin/master
        if ($LASTEXITCODE -ne 0) { throw "master cannot fast-forward cleanly to origin/master." }

        if (Test-LocalBranchExists $tipBranch) {
            Write-Host "Rebasing remaining stack onto origin/master with --update-refs..." -ForegroundColor Cyan
            git checkout $tipBranch
            if ($LASTEXITCODE -ne 0) { throw "Failed to checkout $tipBranch." }
            git rebase --update-refs origin/master
            if ($LASTEXITCODE -ne 0) { throw "Rebase conflict encountered. Resolve or run 'git rebase --abort'." }
        }

        Write-Host "Stack synchronized successfully." -ForegroundColor Green
        $Status = $true
    }

    $queue = Get-QueueSnapshot

    if ($Status) {
        Write-Host ""
        Write-Host "=== PulseMesh Stacked Feature Release Queue ===" -ForegroundColor Cyan
        $queue | Format-Table -AutoSize
        return
    }

    $nextBranch = $queue | Where-Object { $_.State -eq 'QUEUED_LOCAL' } | Select-Object -First 1

    if (-not $nextBranch) {
        $pushedPending = $queue | Where-Object { $_.State -eq 'PR_PUSHED_ON_ORIGIN' }
        Write-Host ""
        if ($pushedPending) {
            Write-Host "All queued branches have already been pushed to origin." -ForegroundColor Yellow
            Write-Host "Pending PR branches awaiting merge on GitHub:" -ForegroundColor Yellow
            $pushedPending | Format-Table -AutoSize
        } else {
            Write-Host "All $($StackBranches.Count) stacked feature branches are already merged in origin/master!" -ForegroundColor Green
        }
        return
    }

    $target = $nextBranch.Branch
    $tipBranch = $StackBranches[-1]
    Write-Host ""
    Write-Host "Next scheduled feature branch: $target ($($nextBranch.SHA))" -ForegroundColor Cyan

    if ($RefreshTimestamp) {
        if ($DryRun) {
            Write-Host "[DRY-RUN] git checkout $target; git commit --amend --no-edit --reset-author" -ForegroundColor Yellow
            Write-Host "[DRY-RUN] git checkout $tipBranch; git rebase --update-refs $target" -ForegroundColor Yellow
        } else {
            $dirtyCheck = git status --porcelain
            if ($dirtyCheck) {
                throw "Working tree has uncommitted changes. Commit or stash before using -RefreshTimestamp."
            }
            $origBranch = (git branch --show-current).Trim()
            git checkout $target
            if ($LASTEXITCODE -ne 0) { throw "Failed to checkout $target for timestamp refresh." }
            git commit --amend --no-edit --reset-author
            if ($LASTEXITCODE -ne 0) { throw "Failed to refresh commit timestamp on $target." }
            if ($target -ne $tipBranch -and (Test-LocalBranchExists $tipBranch)) {
                git checkout $tipBranch
                git rebase --update-refs $target
            }
            if ($origBranch -and (Test-LocalBranchExists $origBranch)) {
                git checkout $origBranch
            }
            Write-Host "Refreshed commit timestamp on $target and re-aligned upper stack." -ForegroundColor Green
        }
    }

    if ($Mode -eq 'pr') {
        $cmd = "git push -u origin $target"
        $prUrl = "$GitHubCompareBase$target`?expand=1"
        if ($DryRun) {
            Write-Host "[DRY-RUN] $cmd" -ForegroundColor Yellow
            Write-Host "[DRY-RUN] Create Pull Request URL: $prUrl" -ForegroundColor Green
            return
        }

        git push -u origin $target
        if ($LASTEXITCODE -ne 0) { throw "Push failed for $target." }

        Write-Host ""
        Write-Host "Pushed $target to origin!" -ForegroundColor Green
        Write-Host "Open Pull Request on GitHub:" -ForegroundColor Cyan
        Write-Host "  $prUrl" -ForegroundColor White
        Write-Host ""
        Write-Host "After merging the PR on GitHub, run:" -ForegroundColor DarkGray
        Write-Host "  powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1 -SyncAfterMerge" -ForegroundColor Gray
    } else {
        $cmd = "git push origin $target`:master"
        if ($DryRun) {
            Write-Host "[DRY-RUN] $cmd" -ForegroundColor Yellow
            Write-Host "[DRY-RUN] git branch -f master $target" -ForegroundColor Yellow
            return
        }

        git push origin "$target`:master"
        if ($LASTEXITCODE -ne 0) { throw "Direct push to origin/master failed for $target." }

        $currentBranch = (git branch --show-current).Trim()
        if ($currentBranch -eq 'master') {
            git merge --ff-only $target
        } else {
            git branch -f master $target
        }

        Write-Host ""
        Write-Host "Landed $target directly into origin/master and updated local master!" -ForegroundColor Green
    }
}
finally {
    Pop-Location
}
