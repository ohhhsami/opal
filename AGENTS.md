# Opal

Opal is a personal app that grows itself. The user talks to Opal, which coordinates helpers that build a real, data-backed app inside a white 3D studio. This repository holds Opal's code and its plan.

## Start here

The plan is in [plan/](plan/README.md). Read `plan/README.md` first. It tells you which of the small plan files to read for the task in front of you. Do not skip it and do not read all of it.

## Run it

There are two folders. `Anegg` is **staging**: the code changes there. `Anegg IN USE`, beside it, is the copy **in use**: it works on the real workspaces and changes only by a release. If the folder you are in holds the file `.egg-in-use`, you are in the copy in use: change nothing in it.

| | Staging (`Anegg`) | In use (`Anegg IN USE`) |
|---|---|---|
| Start | `pnpm staging` (builds, then serves) | `pnpm start`, or double-click `Opal.command` |
| Address | http://127.0.0.1:4318 | http://127.0.0.1:4317 |
| Workspaces and keys | `.staging/` in that folder | `~/Eggs` and `~/.egg` |

```
pnpm install
pnpm staging           # in Anegg: on 4318, with its own workspaces
pnpm release           # tests, builds, commits, tags, and moves the folder in use to that tag
pnpm release --list    # the releases so far
pnpm release --back    # the folder in use goes back one release
pnpm cloud:deploy      # the cloud half, to the owner's Cloudflare account. No Docker
pnpm app               # builds Opal.app (apps/desktop/out) on the folder in use; --here for this folder
```

Staging is a git repository and the folder in use is a clone of it. Commit work in progress on a branch if you like; a release commits whatever is uncommitted and tags it `release-<date>-<time>`.

Open it in Chrome 157 or later. `pnpm dev` runs the daemon and Vite together on port 5173. `pnpm test` runs the tests; the cloud worker's are in `apps/cloud` (`pnpm --filter @egg/cloud test`). A folder is the one in use when it holds the file `.egg-in-use`, which the release writes. `EGG_HOME`, `EGG_CONFIG_DIR`, `EGG_MODELS_DIR`, `EGG_CODEX_HOME` and `EGG_PORT` override where workspaces, keys, the voice models, Opal's own Codex sign-in and the port are. What is built and what is verified: the last section of `plan/12-build-phases.md`.

## Hard rules

1. **Stay inside this folder.** Never read from, copy from or modify anything outside it. Opal is a new application and shares no code with any other project on this machine. The one exception is `pnpm release`, which writes this folder's code to the folder in use. Never edit the folder in use by hand, and never point a test at `~/Eggs` or `~/.egg`.
2. **The plan is the source of truth.** If code and plan disagree, stop and fix one of them on purpose. When a decision changes, update the plan file that owns it in the same change.
3. **Use the newest good technology.** The choices are in `plan/16-technology-choices.md`. Before installing or building on one, check its current docs online: versions there were researched on 2026-11-24 and this area changes monthly. If the owner names a technology, that is the choice. Do not substitute an older equivalent.
4. **Use the defaults.** Undecided things are listed in `plan/13-open-decisions.md` with defaults. Proceed on the default unless that row says to ask the owner first.
5. **Keep files small.** One job per file. Split a source file before it passes about 500 lines, and a plan file before it passes about 200.
6. **The owner's expectations are numbered** E1 to E18 in `plan/00-brief.md`. Cite the number when a choice serves or trades against one.
7. **Little text, in the product and in what you write for the owner.** The owner has banned over-explaining in the interface (E16). Generated UI carries labels and data, not prose.
8. **Ship a PNG with every built-in body.** After adding or changing a 3D creature, run `pnpm creature:thumbnails <creature-id>` and include the 128 × 128 PNG and updated thumbnail index in the same change. The helper and player pickers only load saved thumbnails (E14, E18).
9. **Scratch goes in `.scratch/`, and you delete it.** New test homes, logs, scripts and extra checkouts go in `.scratch/<task>/`, not `.staging/` (which keeps staging's `eggs`, `config`, `models` and the test homes `.claude/launch.json` already names). For a second checkout use `git worktree add .scratch/<task>`, and run `pnpm install` there only if you must run it. Before you finish, delete your `.scratch/<task>/` (`git worktree remove --force` for a checkout) unless the owner asked to keep it. Each install is about 3 GB and the disk fills.

## Vocabulary

Opal, helper, workspace, bus, module, stage, growth. They are defined in `plan/00-brief.md`. Use these words in code and interface.
