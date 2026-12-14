# Guide 08: Git Stacked Branches & Paced Daily Feature Releases

> **Quick Summary:** How we restructured **71 completed PulseMesh files** into **5 cleanly stacked local branches** sitting above `origin/master (82996c6)` so you can review, test, push, and merge **1 complete Feature PR per day** — exactly how senior teams at Meta, Stripe, and Google ship large features without dumping 70+ files in a single night.

---

## 1. Architecture Diagram: Stacked Branches vs `origin/master`

```mermaid
flowchart TB
    M["origin/master (82996c6) - Backend + Phase 5A Already Pushed"]
    B1["Day 1: feat/01-frontend-core-resilience (EventBus, StorageAdapter, OfflineOutbox, NetworkBanner)"]
    B2["Day 2: refactor/02-frontend-srp-and-dry (Auth/Chat/Social/Diagnostics SRP & DRY)"]
    B3["Day 3: feat/03-discord-guilds-and-live-stage (Guilds, Channels, UserVoiceDock, LiveMediaStage)"]
    B4["Day 4: feat/04-frontend-polish-and-tests (Settings, Ctrl+K/Ctrl+/, 404, Block/Unblock, npm test)"]
    B5["Day 5: docs/05-architecture-guides-and-qa (AGENTS.md, ROADMAP, 8 Guides, Phase Logs, Interview Q&As)"]

    M --> B1 --> B2 --> B3 --> B4 --> B5
```

### Why Stacked Branches Instead of Separate Independent Branches?
If Day 3 (`Guilds & LiveStage`) branched directly from `master` without Day 1 (`StorageAdapter` / `uiStore` updates) and Day 2 (`UserAvatar`), Day 3 would **fail to compile** on its own and cause merge conflicts on every PR!
With **Stacked Branches**:
1. Every branch builds cleanly on top of the previous layer (`npm run build` works at every step).
2. Each PR diff shown on GitHub contains **only** the commits belonging to that day's feature (when targeting its parent branch or after merging the previous PR into `master`!).
3. Our local workspace stays checked out on the tip branch (`docs/05-architecture-guides-and-qa`), so all files remain active while `master` waits safely at `82996c6`.

---

## 2. Exact 5-Branch Release Queue Inventory

| Day | Branch Name | Commit Scope | Files Included |
| :--- | :--- | :--- | :--- |
| **Day 1** | `feat/01-frontend-core-resilience` | Resilience Primitives, Mediator & Persistence Adapters | `eventBus.js`, `storageAdapter.js`, `OfflineOutbox.js`, `useNetworkStatus.js`, `NetworkStatusBanner.jsx`, `axios.js`, `AuthContext.jsx`, `notificationStore.js`, `uiStore.js` (9 files) |
| **Day 2** | `refactor/02-frontend-srp-and-dry` | Auth/Chat/Social/Diagnostics SRP & DRY Decomposition | `AuthCardLayout`, `PasswordField`, `UserAvatar`, `ProtectedRoute`, 5 Auth pages, `ConversationItem`, `ChatHeader`, `EmojiPopover`, `MessageInput`, `MessageList`, `MessageBubble`, `useMessageComposer`, `useMessageActions`, `useFriendsQueries`, 3 `social/` tabs + `FriendsHub`, 2 `diagnostics/` tabs + `DiagnosticsDrawer` (25 files) |
| **Day 3** | `feat/03-discord-guilds-and-live-stage` | Discord Guilds, Unified Voice Dock & Live Stage | `workspaceAdapter.js`, `guildStore.js`, `UserVoiceDock.jsx`, `WorkspaceRail.jsx`, `Sidebar.jsx`, `CreateGuildModal.jsx`, `GuildChannelSidebar.jsx`, `GuildChannelView.jsx`, `LiveMediaStage.jsx`, `LiveStagePreviewModal.jsx` (10 files) |
| **Day 4** | `feat/04-frontend-polish-and-tests` | Tabbed Settings, Shortcuts, 404, Moderation & Unit Tests | `ProfileModal.jsx`, `ContactInfoDrawer.jsx`, `CommandPalette.jsx`, `KeyboardShortcutsModal.jsx`, `NotFound.jsx`, `Chat.jsx`, `App.jsx`, `package.json`, `verify-core.mjs` (9 files) |
| **Day 5** | `docs/05-architecture-guides-and-qa` | Constitution, Roadmap, Guides, Phase Logs & Q&As | `AGENTS.md`, `ROADMAP.md`, `docs/features/*`, `docs/guides/*`, `docs/phases/*`, `scripts/release-next-feature.ps1` (19 files) |

---

## 3. Crucial Git Internals: Commit Dates vs PR Merge Dates

Understanding how GitHub records timelines keeps your repository 100% authentic:
1. Every Git commit stores two timestamps: `AuthorDate` and `CommitDate`. Simply running `git push` days later **does not** change those local commit timestamps. Even when 4 stacked branches exist locally, **until a branch is pushed**, GitHub sees nothing — pushing **one branch per day** means only that day's feature appears on GitHub that day!
2. When you merge that daily branch via a **GitHub Pull Request** (*Create a merge commit* or *Squash and merge*), GitHub stamps the `master` commit at the **exact wall-clock time you merged the PR**.
3. If you want the branch commit itself (before pushing) stamped with the current day's timestamp, pass `-RefreshTimestamp` to `scripts/release-next-feature.ps1` (`git commit --amend --no-edit --reset-author` + automatic upper-stack `rebase --update-refs`).
4. After each PR merge on GitHub, running `git rebase --update-refs origin/master` (supported on Git 2.53.0) automatically rebases all remaining stacked branches cleanly onto the updated `origin/master` in **one command**!

---

## 4. Daily Release Workflow Using `scripts/release-next-feature.ps1`

### Step A — Check Your Queue Anytime
```powershell
powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1 -Status
```
Displays whether each branch is `MERGED_IN_ORIGIN_MASTER`, `PR_PUSHED_ON_ORIGIN`, or `QUEUED_LOCAL`.

### Step B — Preview Before Pushing (`-DryRun`)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1 -DryRun
```

### Step C — Push Today's Feature Branch & Open GitHub PR (Recommended Daily Action)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1
```
- Pushes the next `QUEUED_LOCAL` branch to `origin` (`git push -u origin <branch>`).
- Prints a clickable **Create Pull Request** GitHub link (`https://github.com/MohamedFarouk9/Mern-Chat-App/compare/master...<branch>?expand=1`).
- Merge that PR on GitHub!

### Step D — Sync Local Stack After Merging the PR on GitHub
```powershell
powershell -ExecutionPolicy Bypass -File scripts/release-next-feature.ps1 -SyncAfterMerge
```
- Fetches `origin/master`, fast-forwards local `master`, and runs `git rebase --update-refs origin/master` so the remaining branches in your stack slide cleanly onto the new `master` tip.

> **Optional Direct Mode:** If you prefer pushing straight to `master` without opening a PR, pass `-Mode direct` (`git push origin <branch>:master` + moves local `master`).
>
> **Automating Daily:** You can use Antigravity's `/schedule` slash command to schedule a daily check/release workflow that runs `-Status` or pushes one branch per day!

---

## 5. Quick Git Cheat Sheet

| Command | Purpose |
| :--- | :--- |
| `git log --graph --oneline --decorate -n 8` | Visualize `master` and all 5 stacked branches at a glance |
| `git rebase --update-refs origin/master` | Rebase tip branch + update every intermediate stacked branch pointer together |
| `git branch --merged origin/master` | Verify which stacked branches are already landed in `origin/master` |
| `git reflog` | Emergency safety net — recover any branch pointer before a rebase for 90 days |

---

## 6. Staff-Engineer Git Interview Q&A (6 Questions)

1. **Q: What are Stacked PRs, and when should a team use them instead of one giant PR?**  
   *A:* Stacked PRs break a multi-day feature into small, sequential, reviewable layers (`Core` -> `Refactor` -> `Feature UI` -> `Tests` -> `Docs`), where each branch targets or builds cleanly on its predecessor. Reviewers review 300-line cohesive diffs instead of 3,000-line monoliths, cutting review turnaround and bug escape rates.

2. **Q: How did Git 2.38's `--update-refs` solve the classic Stacked PR maintenance headache?**  
   *A:* Previously, rebasing the top branch after Branch 1 merged orphaned Branches 2–4 on the old parent commits, forcing manual `git rebase --onto` on each branch. With `--update-refs`, Git rewrites the entire stack AND updates every intermediate branch reference in one pass.

3. **Q: Why should you never `git add .` when structuring multi-feature commits from a dirty working tree?**  
   *A:* `git add .` blindly stages unrelated work, debug scratch files, or secrets. Staging explicit paths (`git add -- <files>`) enforces atomic commits so each commit compiles, passes tests, and reverts cleanly without collateral damage.

4. **Q: What is the difference between Merge Commit, Squash & Merge, and Rebase & Merge on GitHub?**  
   *A:* **Merge Commit** preserves all branch commits plus a merge node; **Squash & Merge** collapses a noisy feature branch into one clean commit on `master` stamped at merge time; **Rebase & Merge** replays linear commits without a merge node. For solo/portfolio Stacked PRs, **Squash & Merge** or **Merge Commit** keeps `master` crystal clear with real merge timestamps.

5. **Q: Why does fast-forwarding local `master` with `git merge --ff-only origin/master` prevent accidental divergence?**  
   *A:* `--ff-only` refuses to create an accidental merge commit if local `master` drifted from `origin/master`, surfacing divergence immediately instead of polluting history.

6. **Q: If a `git rebase --update-refs` goes wrong mid-stack, how do you recover in 5 seconds?**  
   *A:* Either run `git rebase --abort` during a conflict, or inspect `git reflog` to reset branch pointers back to their exact pre-rebase SHAs (`git branch -f <branch> <old-sha>`).
