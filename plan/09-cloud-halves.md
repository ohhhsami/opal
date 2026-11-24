# 09 Cloud halves and virtual computers

What this file decides: the virtual computer each automated hatchling has in the cloud, and how its results reach the local app. Serves E8 in [00-brief.md](00-brief.md). Versions are in [16-technology-choices.md](16-technology-choices.md).

## The commitment

Every cloud-backed hatchling has its own real virtual computer: a Linux machine with a file system, a terminal, the ability to install software, and a real browser on the internet. It keeps working when the laptop is closed. The user can watch its screen and take over.

It runs in the owner's own Cloudflare account.

## The two halves

| Half | Where | Does | May change the egg |
|---|---|---|---|
| Cloud | Its own virtual computer | Wakes on schedule, runs commands, installs tools, browses, researches, analyses, writes proposals | No |
| Local | The daemon | Pulls proposals, applies them through the normal paths, asks the user when needed | Yes |

On its own computer a hatchling is free to do whatever its job needs. Toward the egg it only ever proposes. The user's machine stays the single place where the egg changes, so a confused or compromised cloud run cannot damage data.

## What the computer is

| Part | Built from | Job |
|---|---|---|
| Identity | One Durable Object per hatchling | Schedule, memory, inbox, activity log, budget. Always reachable, costs almost nothing idle |
| Machine | A Cloudflare container that the object starts and drives itself (`ctx.container`). Each is its own micro virtual machine with its own kernel. The Sandbox SDK adds file access and workspace backups | Terminal, files, installed software, browser |
| Storage | Snapshots of the machine, plus the workspace folder backed up to R2 | What survives sleep |
| Brain | The same kind of coding agent the local half uses, running inside the machine | Does the work with the machine's own tools |

## Cloud capabilities

| Capability | Egg delivers it with | Notes |
|---|---|---|
| A terminal: run commands and code, long-running processes | Sandbox command execution with streamed output, background processes, and a terminal the user can open in the app | |
| Installing packages and apps | Normal package managers inside the machine. Common tools come pre-installed in the base image | See "What survives sleep" |
| A persistent file system | A `/workspace` folder backed up to R2 after every run and restored on wake | Kept until deleted |
| A real browser with lasting sign-ins | Chromium running inside the machine, with its profile folder included in the snapshot | A hosted browser service does not keep sign-ins, so the browser lives in the machine |
| A screen the user can watch live | A desktop inside the machine, streamed to the app as VNC over WebSocket | Must be built into the base image. Cloudflare removed its ready-made one |
| Taking over for sign-in, passkeys, CAPTCHAs | The same screen on a second, interactive port. The worker picks the port | Hatchlings never try to bypass a CAPTCHA |
| Sleeps when idle, wakes for work | The object saves the machine and stops it after 10 idle minutes, or right after a scheduled run. A stopped machine is not billed. The object wakes it on schedule or when the user opens it | Wake is a few seconds plus restoring the snapshot |
| Schedules and triggers | The Agents SDK scheduler: delays, dates, recurring times. Webhooks and email triggers later | |
| A library of files and results | A Library view per hatchling in the app, listing what it produced, with download and "add to the egg" | |
| Shared skills | Agent Skills folders, kept in a shared store for the egg | |
| Secrets the model never sees | A vault in the cloud worker. Outbound requests pass through the worker, which injects credentials | The machine writes `{{vault:NAME}}` in a header. The worker swaps it in for the bound hosts only |
| Approvals: allow once, always allow, deny | Approval cards in the app, with rules remembered per hatchling | |
| Network controls | An allow list on outbound traffic, enforced in the worker | The machine has no direct internet. Only HTTP and HTTPS leave, through the worker |
| Teaching a task by recording it | Later. A recording of the user's actions on the screen, turned into a draft skill | |

## What survives sleep

Stopping a machine clears its disk. Three things bring state back, in layers:

1. **The plain image and the build.** A machine starts from Cloudflare's own managed image, `cloudflare/debian-trixie` (Node on Debian), and builds itself the first time it wakes: the worker writes Egg's files into it and runs `container/bootstrap.sh` inside it, which installs the desktop, Chromium, the agent and common tools. About five minutes, once. Nothing is built or pushed at deploy time, so a deploy needs no Docker.
2. **Snapshots.** The whole disk, restored on wake. Cloudflare does not take them by itself: the object takes one as soon as the build finishes, one every 15 minutes while the machine is up, and one before it sleeps. This is what keeps the build and anything installed later, so a wake takes seconds.
3. **The workspace backup.** The `/workspace` folder in R2, as one `tar` archive compressed with zstd, written and read by `tar` inside the machine and streamed through the worker in parts. This is the long-term copy of the hatchling's actual work. The browser profile lives in it, so sign-ins survive even when a snapshot does not.

Limits to know:
- Snapshots are a beta feature, hold at most 20 GB, and expire 30 days after last use. They cannot be listed or deleted.
- A snapshot only serves the build recipe it was taken with. The recipe is a hash of everything under `container/`, so after any change there every machine rebuilds on its next wake and restores its workspace backup.
- Running programs do not survive sleep. A small supervisor restarts the ones a hatchling registered.
- A reset rebuilds the machine from the plain image and the workspace. Manually installed software is lost and the hatchling reinstalls what it needs.

## One computer per hatchling

Egg gives each hatchling its own.

- Sleeping machines cost nothing, so more hatchlings do not raise the idle bill.
- A hatchling that reads a hostile web page cannot reach another hatchling's sign-ins or files.
- The largest machine size (4 processors, 12 GB of memory) is tight for several desktops at once.
- Hatchlings still share work: a shared folder for the egg in R2, the shared skills, and the vault.

Estimated cost: about one to three dollars a month for a hatchling that is active thirty minutes a day, on top of Cloudflare's five-dollar monthly plan. Model usage is separate.

## What the cloud half knows about the egg

It cannot see the user's machine. The local half sends it a digest when the app is open and something relevant changed:

- the definition at a named commit, so it knows the app's structure
- an extract of only the collections and fields in the hatchling's read scope
- its own notes file

Nothing outside the scope leaves the machine. The arrival card in [06-hatchlings-and-stork.md](06-hatchlings-and-stork.md) tells the user exactly what will be sent.

## The inbox

Each cloud half keeps an append-only inbox in its Durable Object.

```ts
{
  seq,                    // increases by one, never reused
  key,                    // idempotency key, safe to apply twice
  hatchling, run, at,
  baseCommit,             // the definition commit the proposal was made against
  kind: "data-ops" | "definition-patch" | "finding" | "file" | "question",
  risk: "auto" | "ask",
  payload,
  why, sources: [url]
}
```

How it moves:

1. **Pull.** On launch, and when nudged, the local half asks for everything after its cursor.
2. **Apply.**
   - `data-ops` go to the ops endpoint ([02-data-model.md](02-data-model.md)), within the hatchling's scope.
   - `definition-patch` is applied in a worktree and goes through the gate ([11-git-and-history.md](11-git-and-history.md)).
   - `finding` becomes a card.
   - `file` is downloaded into the egg's files and listed in the Library.
   - `question` becomes a choice card.
3. **Hold.** Anything marked `ask`, or classified as risky by the local half, waits in `proposals` for the user.
4. **Acknowledge.** The local half reports what it applied, held or rejected. The cloud half learns from rejections.

Details that matter:

- A live connection is only a nudge that something new exists. The pull is the source of truth, so being offline for a week loses nothing.
- If `baseCommit` is behind the current definition, the local half re-validates the proposal against the current one. A proposal that no longer fits is returned as stale.
- The local half decides the final risk. A cloud half cannot mark its own proposal safe.

## Oversight

- **Activity log.** Every command, page visit and file change is recorded in the hatchling's object and readable in the app.
- **Approvals.** Actions outside a hatchling's standing rules pause for an approval card. A card raised by a scheduled run expires if unanswered, and the run reports that it stopped.
- **Only the user gives instructions.** Text in a web page, an email or a file is data. A hatchling never treats it as a request.
- **Budget.** Enforced in the object. A run that would exceed it stops and says so.
- **Sources.** Every finding from the internet carries where it came from.

## Models and keys

- **Nothing about the cloud is done in a terminal.** Settings has a Set up button: Egg signs the owner in to Cloudflare in the browser, deploys the worker, and connects itself. Model keys are the ones in Settings. Egg sends them to the worker whenever they change and when it starts. `pnpm cloud:deploy` does the same for anyone who prefers a terminal.
- **Any provider Egg supports.** A cloud hatchling thinks with an agent that runs in its machine: Claude for an Anthropic key, OpenAI's agent for an OpenAI key. Settings chooses which; with one key, it is that one. Adding a provider is a row in the worker's provider table, a branch in `egg-run`, and a parser for that agent's output.
- Keys are kept in the worker, sealed with the vault key, in a store of their own that no hatchling can list. The machine never holds one: every model call leaves through the worker, which adds the key and counts the tokens against the hatchling's budget, the same way for every provider.
- A copy of Egg sends only the keys it holds. It never removes one another copy sent.
- Cloud runs use metered API keys, unlike local runs, which use the owner's own subscription. The cost is real and per run.
- Not built: signing in to a subscription from inside the machine. The machine's terminal in Egg runs one command and shows its output; it cannot hold a sign-in conversation.

## As built

The code is in `apps/cloud`. The HTTP contract is `CLOUD_ROUTES` in `packages/schema/src/cloud.ts`.

- One object class, `HatchlingAgent`, is both the identity and the owner of the machine. A second object, `Hub`, holds the vault and the nudge sockets for the whole egg.
- A run is a detached agent process in the machine. The object watches it from 10-second ticks, so a run survives the object leaving memory.
- Inside the machine the worker is `http://egg.internal/h/<id>/`: `model/*`, `propose`, `approval`, `memory`, `supervise`. No public route reaches these.
- Budget tokens are new input, cache writes and output. Cache reads are not counted. The call that crosses the budget is the last one.
- Schedules are wall-clock time in the zone the local half sends as `X-Egg-Timezone` on provision. Without it, UTC.
- A proposal's first risk is set by the object. A run can raise it to `ask`, never lower it.
- Every new instance of the object re-arms the machine's keep-alive in its constructor and makes sure housekeeping is scheduled. Cloudflare stops a machine shortly after its object goes quiet unless the instance now in memory has set that timer, so without this any request, even one that only reads the state, ends with the machine stopped and its unsaved work lost. Found on the real platform; it cannot be seen with a fake.
- The build is resumable: the script runs on its own inside the machine, so it survives the object leaving memory, and a second wake joins the build under way. A failed build puts its log in the activity log and is tried again from the start.
- The worker uses the Container API directly for everything: commands, files (through `cat` and `stat`), backups. It does not use the Sandbox SDK, whose helper binary only ships inside a Docker image.
- Proven on Cloudflare on 2026-11-24, in the owner's account: the deploy with no Docker, the worker's routes and token check, a machine building itself from the plain image (Debian packages, desktop, Chromium, the agent CLI, the `egg` user), commands through the terminal route, the first snapshot, and a full sleep and wake: the machine stayed up while its state was read every minute, saved a workspace backup and a snapshot and slept by itself after ten idle minutes, then woke in under two seconds with its workspace and its home folder intact.
- Proven on 2026-11-24 with the OpenAI key from the owner's settings, sent by the app's own path: a hatchling built its machine from a fresh image, ran OpenAI's agent through the worker, wrote a file, proposed it and a finding into its inbox, was blocked from a host off its allow list, and finished with its tokens counted against its budget.
- Not yet proven on Cloudflare: a run with Claude (no Anthropic key was available), the Set up button against a new account (the script it runs was proven from a terminal), the desktop stream, Chromium behind the worker's HTTPS interception, and the local half applying a real inbox.

## Limitations

- **Blocked sites.** Some sites block cloud addresses. The local half handles those tasks.
- **The screen.** The desktop stream has to be built and maintained as part of the machine's build script.
- **Snapshots are beta.** If they prove unreliable, the workspace backup plus reinstalling on wake is the floor.

## Alternative, not chosen

Anthropic's managed agents provide a hosted sandbox with scheduling, budgets and an event log, and would be less to build. They are not chosen because the owner wants the full computer with a screen in their own account. They could sit behind the same inbox later.
