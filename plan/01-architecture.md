# 01 Architecture

What this file decides: the parts of the system, where each runs, the stack, and the layout on disk. Each part has its own file for detail.

## The parts

| Part | Runs on | Job |
|---|---|---|
| Daemon | The user's machine | Owns the workspace: files, database and git. Runs assistants. Serves the app |
| App | A browser window, or Opal.app (`apps/desktop`) | The spatial shell, the panels and the stage |
| Assistant run | The user's machine, as a child process | An agent CLI doing one job in its own worktree |
| Voice | OpenAI GPT-Live, connected from the page | Converses. A fast drawer model behind it calls tools that run in the page |
| Judges | A provider or a local model | Fast typed checks |
| Cloud half | Cloudflare | An assistant's own virtual computer, with its schedule, memory and inbox |

## How things flow

1. **You edit in the app.** The page sends the change to the daemon. The daemon stores it and every open view updates.
2. **You talk.** The voice converses while a fast drawer model calls tools in the page. Small things happen at once, as in flow 1. Bigger things go to an assistant run.
3. **An assistant extends the app.** It works in a worktree. The daemon checks the result at the gate, commits it, and the app reloads the definition.
4. **A cloud assistant finds something.** It writes a proposal to its inbox. The local half pulls it and applies it through flows 1 and 3, with your approval where needed.
5. **The owner asks to look from their chat.** The worker hosts a private link for 5 minutes. For Opal's own UI the local half opens a socket out to the worker and answers requests through it: one of two ways anything outside the Mac reaches the daemon, and only while that link lives ([52-private-links.md](52-private-links.md)). The other is a paired phone, through a sealed channel the Mac answers ([57-phone-app.md](57-phone-app.md)).

## Invariants

These hold everywhere. A design that breaks one is wrong.

1. **The supported data path is the daemon's ops endpoint.** App pages, embeds and assistant tools use it. An owner-authorized CLI can access the computer directly and bypass this path. See [02-data-model.md](02-data-model.md).
2. **Normal definition changes go through the gate.** An owner-authorized CLI can access files and git directly, bypassing validation and Opal's timeline. See [11-git-and-history.md](11-git-and-history.md).
3. **Assistants build pages from blocks.** HTML is only for what people other than the owner visit or act on, and what changes on it is Opal records with an Opal page to change them. Such a website or other artifact is free: real files in `sites/<page id>/`, any size, the open web, shown on a page by a sandboxed `Embed` that sees only the page's named query results and a scoped data-ops bridge. See [04-ui-library.md](04-ui-library.md).
4. **The owner-authorized CLI runs with the local user's permissions.** The cloud half still proposes to the workspace; local CLI work can directly change any resource the owner can reach. See [05-agent-runtime.md](05-agent-runtime.md) and [09-cloud-halves.md](09-cloud-halves.md).
5. **Structured app pages never hold provider keys.** The owner-authorized CLI runs as the owner and may read any local credentials the owner can read.
6. **Opal records actor and reason for changes made through Opal's tools.** Direct CLI changes may have no Opal history entry.
7. **Opal's code and the user's workspaces live in separate folders.**
8. **Nothing one request, assistant or missing thing does stops the daemon.** A session that cannot be resumed, a file that is gone, a process that ends early, an address that cannot be read: each ends that one piece of work, which says so. The daemon listens before it opens the workspace, so a second copy started by mistake stops there and touches nothing; a workspace that cannot be opened is said in the page, with a way to try again. What nothing caught is written to `trouble.log` beside the keys and the daemon goes on (`keep-running.ts`); past 30 of them in ten seconds it stops.

## Stack

TypeScript end to end, so the daemon, the app and the cloud half share one schema package. This is the default in [13-open-decisions.md](13-open-decisions.md).

| Layer | Choice |
|---|---|
| Daemon | Node 26, SQLite, a small HTTP server, server-sent events |
| App | React 19 with Vite 8. TanStack DB for live data. three.js on WebGPU for the room |
| Generated UI | A2UI 1.0 with Opal's own catalogue |
| Schemas | zod 4, in a shared package |
| Cloud | Cloudflare Workers, Durable Objects with the Agents SDK, Sandbox SDK |
| Assistant brain | A coding agent the user already has. Claude first, through the Claude Agent SDK. Others through the Agent Client Protocol |
| Voice | OpenAI GPT-Live |
| Wrapper | Opal.app: Electron, built by `pnpm app`. It runs the daemon of the folder in use (or attaches to one already running) and opens one window on it. `pnpm app --standalone` makes one for another Mac that carries the code and sets itself up ([53-mac-app.md](53-mac-app.md)). A browser still works |

Exact versions, how settled each one is, and the fallbacks are in [16-technology-choices.md](16-technology-choices.md). The primary 3D path needs a Chromium-based browser at version 157 or later.

## Source layout

This repository holds Opal's code and this plan.

```
apps/
  daemon/        the local daemon
  web/           the app
  cloud/         the Cloudflare worker
packages/
  schema/        shared types: ops, specs, blocks, hatchlings, growth, inbox
  checker/       the validator used by the app, the daemon and the gate
  blocks/        block renderers and their schemas
  shell/         the spatial shell
  voice/         the engine contract and engines
  hands/         hand tracking
plan/            this plan
```

Keep modules small: one job per file, and split a file before it passes about 500 lines. Agents that maintain this code read small files far more reliably than large ones.

## A workspace on disk

Each workspace is a folder outside this repository.

```
~/Eggs/<name>/
  definition/            a git repo: what the app is
    egg.json             name, format version, theme overrides
    RULES.md             house rules for hatchlings
    collections/<id>.json
    views/<id>.json
    pages/<id>.json
    hatchlings/<id>.json
    hatchlings/<id>.notes.md   what that hatchling has learned about this workspace
    recipes/<id>.json
    migrations/<n>-<slug>.json
    notes/deferred/<run>.json  what a run deliberately left out
  data/egg.sqlite        what the app holds
  files/                 attachments
  runs/                  run logs and worktrees, never tracked
```

One entity per file. Navigation is derived from the pages, so no single file is edited by everyone.

## Staging and in use

Opal's code lives in two folders, so a change is tried before it reaches real data.

- **Staging** is where the code changes. It keeps its own workspaces and keys in `.staging/` inside the folder and listens on port 4318.
- **In use** is a second folder beside it, named after the first with ` IN USE` added. It works on the real workspaces in `~/Eggs` with the keys and the voice models in `~/.egg`, on port 4317. Nobody edits it.
- **A release** is the only way the folder in use changes. Staging is a git repository and the folder in use is a clone of it. `pnpm release` runs the tests, builds, commits whatever is uncommitted, tags the commit `release-<date>-<time>`, then moves the folder in use to that tag, installs and builds there. It refuses a target that is not empty and not already a folder in use.
- **Going back** is the same move to an older tag: `pnpm release --back` for one release, `pnpm release --to <tag>` for any. It changes code only. Workspaces keep their own history ([11-git-and-history.md](11-git-and-history.md)).
- A folder knows which it is by one file, `.egg-in-use`, which the release writes. Without it, a copy is staging. So a fresh checkout can never touch real workspaces by accident, and both can run at once.
- A staging copy says "staging" in its browser tab, and nowhere else (E16).
- **A daemon left running across a release starts itself again.** It reads `release.json`, which a release writes last, every two seconds. When the release is no longer the one it started on and no run is queued, running or checking, it closes and replaces itself in place (`process.execve`): same terminal, same process number, new code. Staging has no `release.json`, so nothing there restarts.
- **A page left open across a release loads itself again.** The page is named by its build (the name of its entry script). When its event stream opens a second time, the daemon has been away and come back: the page asks `GET /api/build`, and reloads if the build is no longer its own. The page shell is never cached; its scripts are.

## Live updates

The daemon keeps one numbered event stream per workspace: data changes, definition reloads and run events. The app subscribes over server-sent events and, after a reconnect, resumes from the last number it saw. In the app the stream feeds TanStack DB collections, so views are live queries with optimistic updates and no hand-written refetching. Run events are also appended to a log file per run, so a daemon restart loses nothing.

## Setup

First launch is four steps, each checked before the next, over one scene that grows with them ([48-onboarding.md](48-onboarding.md)):

1. The model: sign in to Claude or ChatGPT, or pay by use.
2. The voice: on this Mac, or GPT-Live with an OpenAI key.
3. Connections, if any: a cloud, a chat app, other apps.
4. The owner's name.

The workspace is made unasked and named Home. Keys are stored in a file in the user's home folder, readable only by the owner. Then the studio opens with Opal's orb in view (E2).
