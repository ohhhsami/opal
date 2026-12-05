# 11 Git and history

What this file decides: how changes to a workspace are recorded, reviewed and undone, and how standing rules are enforced when an assistant extends the app.

Short answer to "does git help?": yes for the app's definition, no for its data, and no for tiny edits.

## Git is automatic and invisible

The owner's requirement: git in Opal is automatic. It is not a panel the user operates.

- The repo is created when the workspace is created. There is no "connect" or "init" step.
- Every commit is made by the daemon, on its own: one per assistant run, one per burst of user edits. Nobody writes a commit message or presses commit.
- The user never sees git words. No commit box, no staging, no branch menu, no merge screen. They see a timeline of changes in plain language, with undo.
- Branches and worktrees are internal machinery. They are created and removed by the daemon.
- A conflict is never shown as a git conflict. It becomes a question from Opal: "two changes touched Orders, which should win?"
- Nothing is ever left uncommitted. On startup the daemon commits any stray change on the main tree as a recovery commit before doing anything else.

## Two kinds of change, two histories

| | Definition | Data |
|---|---|---|
| What | Collections, fields, pages, views, assistants, rules | Records, links, files |
| Where | Small text files in a git repo | SQLite |
| Unit of history | One commit per assistant run or accepted change | One journal batch per action |
| Undo | A revert, made as a new commit | Reversing the batch |
| Redo | A revert of that revert | Putting back what the batch made |

The app shows one timeline that merges both by time: what changed, who did it, and why. Each entry has undo, and an undone entry has redo in the same place. Redo refuses, and says so, when later changes are in the way.

## What git is used for

1. **Atomic changes.** A run works in its own worktree. Nothing reaches the live app until it passes the gate, so a half-finished run never shows a broken app.
2. **Attribution.** Every commit names the assistant, the run and the request that caused it.
3. **Review.** A risky change is a diff the user approves, shown with the impact arrangement from [07-stage-voice-canvas.md](07-stage-voice-canvas.md).
4. **Undo.** A whole expansion is reverted in one step. History is never rewritten.
5. **Trying things.** Later, a growth path can be built on a branch and previewed before it is accepted.
6. **Backup.** Optionally, a private remote for the definition only.

## What git is not used for

- **Data, attachments, run logs, worktrees, anything generated.** Ignored from the first commit.
- **Every small edit.** When the user edits the definition in place (renames a label, reorders columns, switches a layout), the daemon writes the file on the main tree and commits once, after 30 idle seconds or on leaving the page. Instant undo and redo (Cmd+Z, Cmd+Shift+Z) come from in-memory stacks, not from git. A change made from the field menu is the exception: pending edits are committed first and the change gets a commit of its own, so its undo reverses that change and nothing else.
- **Merging large shared files.** The definition is one entity per file ([02-data-model.md](02-data-model.md)), so two changes rarely touch the same file.

## The gate

Every definition change made by an assistant takes this path:

1. The daemon creates a worktree and a branch `run/<id>` from main.
2. The assistant edits files there. It can ask for a check at any time and gets precise errors back.
3. When the run ends, the daemon does the following. The assistant does none of it.
   - **Confine.** The diff may touch only the paths this assistant's scope allows.
   - **Validate.** Schemas, references (every binding resolves), the UI checker from [04-ui-library.md](04-ui-library.md), and a migration file for any destructive data change.
   - **Classify.** Additive changes (a new collection, page, view or field) are applied. Destructive or wide changes (a delete, a type change, removing a page, changing an assistant's scope, editing the rules) wait for the user. For a delegated edit confined to collections, pages and views, the owner’s original request can approve the exact diff ([06](06-hatchlings-and-bus.md), E9, E16).
   - **Commit and merge.** One commit on main per run, with trailers.
4. If validation fails, nothing merges. Errors go back to the assistant until it passes, with no count of tries (the owner, 2026-11-30). Only a fix that makes no progress, the very same errors four times running, is given up: the failure is reported and the branch is kept for inspection.
5. If main moved under the run and the same file changed, the daemon tries one rebase. When workspace.json is the only file that clashed, it is merged by what it holds (`definition/merge-egg.ts`): runs side by side that each add a module both go in, and a setting one side changed and the other left alone takes the change. Only the same module or setting changed both ways is a clash. A real conflict becomes a proposal for Opal to reconcile with the user. It is never resolved silently. Accept means the run's change wins each clash, and the rest of main stays; decline keeps main. Accepting never raises the same question again: a change that still cannot apply is dropped with a notice.

The gate fails closed for changes that reach it. If the validator crashes, the change is rejected. The owner chose unrestricted local CLI access on 2026-11-27; a command can edit the worktree or the user's files and run git directly, bypassing this gate and the timeline. This is an intentional exception to E1 and E7. The assistant brief should prefer the structured Opal tools so normal changes remain validated and visible.

Commit format:

```
Add supplier price tracking

Hatchling: h_first
Run: r_20261124_0931
Request: track supplier prices weekly
Growth-Path: gp_12
Data-Seq: 48211
```

## Repo rules

Rules come in three layers, strongest first.

1. **Structural for normal Opal tools.**
   - Opal's file tools stay inside the run worktree; the daemon commits.
   - Those writes pass the gate.
   - The owner-authorized CLI is outside this boundary and can use git, alter files and bypass the gate.
2. **Checked. Blocks at the gate.**
   - The UI checker rules and reference integrity.
   - Anything else that can be decided by code.
3. **House rules. Prose.**
   - `RULES.md` in the definition repo: a generated base plus the user's own rules, such as "money is always in SGD" or "never delete a record, archive it".
   - Given to every assistant at the start of every run.
   - Where a house rule can be put as one yes or no question, a typed-judgment model checks each change against it at the gate and flags it. A flag appears on the change. It does not block.
   - A house rule that matters enough should be promoted to layer 2 as code.

Why this order: prose rules decay over a long session, and tool hooks exist on only some CLIs and can fail without notice. Normal Opal tools enforce these rules at the gate. The owner's unrestricted CLI choice deliberately leaves that route open to direct machine access.

## Concurrency

- One daemon process owns all git operations for a workspace and runs them through one queue.
- Worktrees isolate assistants that run at the same time.
- The user's own edits go straight to main. A run merges onto whatever main is when it finishes.
- Stale lock files are cleared on startup.

## Data and definition together

- Records store values by field id. Removing a field from the definition hides its values and does not delete them, so reverting the commit brings them back.
- Destructive data transforms (merging collections, splitting a field) are migration files in the definition. The daemon snapshots the database file, then applies the migration once.
- Each data journal batch records the definition commit it was made under. Each commit records the journal position in `Data-Seq`.

## Failures this design prevents

| Failure | What Opal does |
|---|---|
| Manual commits leave no answer to "what did this run change" | The daemon commits once per run, with the run in the trailers |
| Normal assistant runs sharing one working tree | A worktree per run. The owner-authorized CLI can still run git directly and bypass this isolation |
| Line merges silently corrupting large JSON files | One entity per file, and validation after every merge |
| Generated binaries making the repo slow and pushes fail | Only the definition is tracked |
| Rule hooks that exist on one agent only, and fail open | The gate is in the daemon and fails closed |
| An access token leaking into git config through a remote URL | Use a credential helper, never a token in a URL |
