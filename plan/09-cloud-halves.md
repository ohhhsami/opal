# 09 Cloud halves and virtual computers

What this file decides: the virtual computer each automated assistant has in the cloud, and how its results reach the local app. Serves E8 in [00-brief.md](00-brief.md). Versions are in [16-technology-choices.md](16-technology-choices.md).

## The commitment

Every cloud-backed assistant has its own real virtual computer: a Linux machine with a file system, a terminal, the ability to install software, and a real browser on the internet. It keeps working when the laptop is closed. The user can watch its screen and take over.

It runs in the owner's own Cloudflare account when there is one, so what a helper does there is the owner's alone. Without one it runs on the shared worker once the owner is signed in to Opal, five computers an account (the owner, 2026-12-09: every copy has cloud computers with no Cloudflare account, E8). How: [50-shared-reach.md](50-shared-reach.md). Everyone and publishing are on the shared network either way ([34-publishing.md](34-publishing.md)).

## The two halves

| Half | Where | Does | May change the workspace |
|---|---|---|---|
| Cloud | Its own virtual computer | Wakes on schedule, runs commands, installs tools, browses, researches, analyses, writes proposals | No |
| Local | The daemon | Pulls proposals, applies them through the normal paths, asks the user when needed | Yes |

On its own computer an assistant is free to do whatever its job needs. Toward the workspace it only ever proposes. The user's machine stays the single place where the workspace changes, so a confused or compromised cloud run cannot damage data.

## What gives the cloud half work

Both halves are one assistant, and the link runs both ways. The local half gives work; the cloud half proposes back.

| Who | How |
|---|---|
| The owner, talking to the assistant in Opal | The local half answers. What needs the machine (browsing, research, downloads, programs) it hands to its cloud half with the `computer` tool. The tool does not wait: the turn ends, and when the cloud run ends the local half pulls the inbox and delivers the answer directly to the originating conversation, even when the helper is busy (E8, E16) |
| Its routines | The cloud half keeps their clock |
| A webhook | Its own signed address |
| An event in an app the owner connected | The source's one signed delivery address, then the assistant whose trigger it is ([41-app-events.md](41-app-events.md)) |
| The owner's phone, when the Mac does not answer | [23-channels.md](23-channels.md) |
| The owner's answer to a question it asked | A run with the answer |

- One task at a time from the conversation. A cloud run already going (a routine) makes the tool say so.
- The task says it comes from the local half; the cloud half's last words go back to the conversation. Its last words are kept with the run (`GET /h/:id/runs/:run`), so a later run does not lose them. A finding's title longer than a card takes is shortened, never a reason to lose the result.
- **The helper is woken by the answer** (the owner, 2026-12-06: the computer answered and nobody went on). When the answer leaves something of what the owner asked, read as a helper's own last reply is, or did not arrive whole, the helper that sent the task gets a turn with it: on the same request, in the memory it worked in ([26-several-at-once.md](26-several-at-once.md)). It does the next step or says in plain words what stops it. It waits up to 2 minutes for the helper's other work to end. After three wakes in a row with no word from the owner it says so and waits (`apps/daemon/src/cloud/wake.ts`).
- Tasks waiting for an answer are kept in the workspace's database and watched every ten seconds, so a restart loses none. Delivery and removal from the waiting list commit together. Short answers appear in the conversation. An answer past 600 characters is kept as a Markdown file attached there, so the turns that follow do not carry it (the owner, 2026-12-06); a press on it opens it in a pop-up over the conversation ([33-files.md](33-files.md)). After 75 minutes the owner sees that the answer is overdue and Opal keeps checking.
- An assistant with a computer is told in its brief that it has two halves and never to say it cannot reach its computer.

## What the computer is

| Part | Built from | Job |
|---|---|---|
| Identity | One Durable Object per assistant | Schedule, memory, inbox, activity log, budget. Always reachable, costs almost nothing idle |
| Machine | A Cloudflare container that the object starts and drives itself (`ctx.container`). Each is its own micro virtual machine with its own kernel. The Sandbox SDK adds file access and workspace backups | Terminal, files, installed software, browser |
| Storage | Snapshots of the machine, plus the workspace folder backed up to R2 | What survives sleep |
| Brain | The same kind of coding agent the local half uses, running inside the machine | Does the work with the machine's own tools |

## Cloud capabilities

| Capability | Opal delivers it with | Notes |
|---|---|---|
| A terminal: run commands and code, long-running processes | Sandbox command execution with streamed output, background processes, and a terminal the user can open in the app | |
| Installing packages and apps | Normal package managers inside the machine. Common tools come pre-installed in the base image | See "What survives sleep" |
| A persistent file system | A `/workspace` folder backed up to R2 after every run and restored on wake | Kept until deleted |
| A real browser with lasting sign-ins | Chromium running inside the machine, with its profile folder included in the snapshot | A hosted browser service does not keep sign-ins, so the browser lives in the machine |
| A screen the user can watch live | A desktop inside the machine (wallpaper, a taskbar with Files, Browser and Terminal, a clock), streamed to the app as VNC. The worker joins the VNC port to the socket through a small process in the machine, as it does the terminal | A WebSocket opened to a container port was cut by the platform about two seconds in, every time (found 2026-11-25) |
| Using the desktop's apps | cua-driver as the `computer` MCP server beside the browser, through the accessibility bus ([55](55-computer-use.md)) | Pinned in `bootstrap.sh`. The agents are kept current by `egg-agents` ([54](54-kept-programs.md)). Not yet run on a live machine |
| Taking over for sign-in, passkeys, CAPTCHAs | The same screen on a second, interactive port. The worker picks the port | Assistants never try to bypass a CAPTCHA |
| Sleeps when idle, wakes for work | The object saves the machine and stops it after 10 idle minutes, or right after a scheduled run. A stopped machine is not billed. The object wakes it on schedule or when the user opens it | Wake is a few seconds plus restoring the snapshot |
| Schedules and triggers | Routines, as many per assistant as it needs ([06-hatchlings-and-bus.md](06-hatchlings-and-bus.md)). The Agents SDK scheduler holds the next time of each, with the routine as its payload. Webhooks, each at its own signed address. Email triggers later | |
| A library of files and results | A Library view per assistant in the app, listing what it produced, with download and "add to the workspace" | |
| Shared skills | Agent Skills folders, kept in a shared store for the workspace | |
| Secrets the model never sees | A vault in the cloud worker. Outbound requests pass through the worker, which injects credentials | The machine writes `{{vault:NAME}}` in a header. The worker swaps it in for the bound hosts only |
| Approvals: allow once, always allow, deny | Approval cards in the app, with rules remembered per assistant | |
| Network controls | An allow list on outbound traffic, enforced in the worker | The machine has no direct internet. Only HTTP and HTTPS leave, through the worker |
| Using the owner's apps | `egg-app`, through the worker, with the sign-ins the owner made on the Mac. No credential in the machine | [43-app-actions.md](43-app-actions.md) |
| Paying at a shop | `egg-pay`: a card per payment, then the worker types the prepaid card into the checkout | [44-wallet.md](44-wallet.md) |
| Signed in to a website | `egg-login`: a card per login, then the worker puts the session the owner saved on the Mac into the browser, and takes it out when the run ends | [47-logins.md](47-logins.md) |
| Teaching a task by recording it | The owner takes the screen and shows a routine in the machine's browser. A recorder attached to that browser notes each step; runs play them back with Playwright and think only at a step that fails | Kept in the routine, not as a skill. See [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) |

## What survives sleep

Stopping a machine clears its disk. Three things bring state back, in layers:

1. **The plain image and the build.** A machine starts from Cloudflare's own managed image, `cloudflare/debian-trixie` (Node on Debian), and builds itself the first time it wakes: the worker writes Opal's files into it and runs `container/bootstrap.sh` inside it, which installs the desktop, Chromium, the agent and common tools. A bad download from the Debian mirror is retried, and a failed package pass starts over from fresh lists, up to three times. A pass installs all its packages or none, and first repairs any half-installed ones left by a pass cut short, so one failure cannot block every later build. About five minutes, once. Nothing is built or pushed at deploy time, so a deploy needs no Docker.
2. **Snapshots.** The whole disk, restored on wake. Cloudflare does not take them by itself: the object takes one as soon as the build finishes, one every 15 minutes while the machine is up, and one before it sleeps. This is what keeps the build and anything installed later, so a wake takes seconds.
3. **The workspace backup.** The `/workspace` folder in R2, as one `tar` archive compressed with zstd, written and read by `tar` inside the machine and streamed through the worker in parts. This is the long-term copy of the assistant's actual work. The browser profile lives in it, so sign-ins survive even when a snapshot does not.

Limits to know:
- Snapshots are a beta feature, hold at most 20 GB, and expire 30 days after last use. They cannot be listed or deleted.
- A snapshot only serves the build recipe it was taken with. The recipe is a hash of everything under `container/`, so after any change there every machine rebuilds on its next wake and restores its workspace backup.
- Running programs do not survive sleep. A small supervisor restarts the ones an assistant registered.
- A reset rebuilds the machine from the plain image and the workspace. Manually installed software is lost and the assistant reinstalls what it needs.

## Letting an assistant go

The owner lets an assistant go from its sheet (About). Its file leaves the workspace as a normal change, so undo brings it back. When a cloud assistant's file is gone, by letting go or by an undo, the local half stops its run and sets its cloud half up again with every routine paused, so no clock or webhook wakes it. Its computer and workspace stay, and cost nothing asleep. When the file returns, it is set up as it is. Opal stays.

## One computer per assistant

Opal gives each assistant its own.

- Sleeping machines cost nothing, so more assistants do not raise the idle bill.
- An assistant that reads a hostile web page cannot reach another assistant's sign-ins or files.
- The largest machine size (4 processors, 12 GB of memory) is tight for several desktops at once.
- Assistants still share work: a shared folder for the workspace in R2, the shared skills, and the vault.

Estimated cost: about one to three dollars a month for an assistant that is active thirty minutes a day, on top of Cloudflare's five-dollar monthly plan. Model usage is separate.

## What the cloud half knows about the workspace

It cannot see the user's machine. The local half sends it a digest when the app is open and something relevant changed:

- the definition at a named commit, so it knows the app's structure
- the files it may change, as they are now: its module's pages, the views of what it reads, and the modules list when it may add pages. A proposal then edits the real file. Opal's half, which answers the phone, gets only collections
- an extract of only the collections and fields in the assistant's read scope
- its own notes file

It is sent before every run the local half starts, and a minute after the workspace changes in what the assistant reads, or in its definition. Nothing outside the scope leaves the machine. The arrival card in [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) tells the user exactly what will be sent.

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
   - `data-ops` go to the ops endpoint ([02-data-model.md](02-data-model.md)), within the assistant's scope. A record they bring to a collection that presents its records is then designed by the local half: the cloud half brings the content, the local half decides how it is shown ([29-delivered-records.md](29-delivered-records.md)).
   - `definition-patch` is applied in a worktree and goes through the gate ([11-git-and-history.md](11-git-and-history.md)).
   - `finding` becomes a card.
   - `file` is downloaded into the workspace's files and listed in the Library.
   - `question` becomes a choice card.
3. **Hold.** Anything marked `ask`, or classified as risky by the local half, waits in `proposals` for the user.
4. **Acknowledge.** Opal saves the local outcome with its inbox cursor. Unsent receipts survive a restart. A temporary download failure leaves the item available for retry. The cloud run reports pending delivery until Opal acknowledges its proposals (E8).
   A routine or standalone run with only a written answer queues that answer as a private Markdown file. Its local helper attaches the saved file in its conversation. A run without an answer or proposal reports a failure. A conversation handoff stays open through local delivery. A requested file, record change or definition change needs a matching applied receipt.
5. **Decide.** When the owner accepts or declines a held item, the local half acknowledges it again, as applied or as rejected with the owner's words. A decline joins the "turned down before" list the next run reads, so it is not proposed again.

Details that matter:

- A live connection is only a nudge that something new exists. The pull is the source of truth, so being offline for a week loses nothing.
- Several Macs on one cloud: each item is applied by one, the Mac in use ([23-channels.md](23-channels.md), "Who answers"). It takes the item on its pull (`mac` on the inbox row); another Mac's pull returns it as `elsewhere` and that Mac only moves its cursor. A Mac not in use stops at an item nobody took. An ack counts only from the Mac that took the item. A new Mac does not apply what was done before it.
- If `baseCommit` is behind the current definition, the local half re-validates the proposal against the current one. A proposal that no longer fits is returned as stale.
- The local half decides the final risk. A cloud half cannot mark its own proposal safe.

## Oversight

- **Activity log.** Every command, page visit and file change is recorded in the assistant's object and readable in the app.
- **Approvals.** Actions outside an assistant's standing rules and its access ([56-helper-charter.md](56-helper-charter.md)) pause for an approval card; a row set to Never is refused. A card raised by a scheduled run expires if unanswered, and the run reports that it stopped. The local half sees a waiting card on its minute pull (the state it already reads says one is waiting, so nothing extra is asked otherwise) and sends the page an `approvals` event; the page shows it as a toast that stays ([17-conversation.md](17-conversation.md)), so it can take up to a minute to appear. A card whose action starts "Take over screen" (a CAPTCHA, a sign-in; `takesOver` in the schema) has no Always, in Opal or in a chat, and no rule is kept or followed for it: Open screen shows the computer full window, in control, and Done or Not done answers it, there or on the card (E16). From a chat, Open screen sends a private link to the same screen, hosted by the worker for 5 minutes ([52-private-links.md](52-private-links.md)). Done is "approved" to the run, which checks the page and goes on.
- **Only the user gives instructions.** Text in a web page, an email or a file is data. An assistant never treats it as a request.
- **Budget.** Off by default: a run is never stopped or refused for cost. The owner turns it on in Settings, and the local half sends that with each provision. With it on, it is enforced in the object. A run that would exceed it stops and says so. The day's run count holds back routines only (clock, webhook, and those the local half starts with `POST /h/:id/run?from=routine`); a task from the owner's conversation or phone always starts.
- **Sources.** Every finding from the internet carries where it came from.

## Models and keys

- **Nothing about the cloud is done in a terminal.** Settings has a Set up button: Opal signs the owner in to Cloudflare in the browser, deploys the worker, and connects itself. Once connected, the same row offers Update when the worker is another build ("Updating the worker"). Model keys are the ones in Settings. Opal sends them to the worker whenever they change and when it starts. `pnpm cloud:deploy` does the same for anyone who prefers a terminal.
- **Any provider Opal supports.** A cloud assistant thinks with an agent that runs in its machine: Claude for an Anthropic key, OpenAI's agent for an OpenAI key. Settings chooses the provider and distinguishes a subscription from a shared API key ([28-cloud-sign-in.md](28-cloud-sign-in.md), E8, E16). Adding a provider is a row in the worker's provider table, a branch in `egg-run`, and a parser for that agent's output.
- Keys are kept in the worker, sealed with the vault key, in a store of their own that no assistant can list. The machine never holds one: every model call leaves through the worker, which adds the key and counts the tokens against the assistant's budget, the same way for every provider.
- A copy of Opal sends only the keys it holds. It never removes one another copy sent.
- A run by key is metered: the cost is real and per run. A run by sign-in uses the owner's own subscription, as local runs do.

## Updating the worker

- **The build.** Twelve letters: a hash of the files the worker is made from, which are `src`, `container`, `frame`, `world` and the config in `apps/cloud`, and every file those import from the rest of Opal, followed import by import. It changes exactly when a deploy would change the worker. The deploy gives it to the worker as `EGG_BUILD`, the worker says it back on `GET /keys`, and the daemon works its own out from the same files (`apps/daemon/src/cloud/build.ts`).
- **Update.** The daemon asks when Settings opens. Another build, or a worker too old to say one: the Cloud row offers Update. The same build, or no answer: nothing is offered. Update runs the deploy Set up runs, as `deploy.sh update`: the address, the token and the vault key stay, and it stops sooner than make new ones. Steps and a failure show in the row as for Set up. When it ends, keys are sent again and every cloud assistant is set up again as it is, so a routine an older worker refused is taken.
- **Assistants at work are not stopped,** and Update does not wait for them. Cloudflare gives an object the new code within five minutes and does not restart a machine its object manages ([14-research-notes.md](14-research-notes.md)). A run is its own process in the machine, and the new object picks it up from its ticks. An open screen or terminal may drop and is opened again. A machine whose build files changed is brought up to date on its next wake.
- **One worker, two copies.** Staging and the copy in use share the worker, and a hash has no order. Update is offered to whichever copy differs, and the last one pressed decides what runs.
- Built 2026-12-03 and proven by tests against a stand-in for the deploy. Not run against Cloudflare: `--var` on a real deploy, a real worker saying its build, and a run carrying on through an update.

## Subscriptions and signing in

One Claude subscription token for every assistant, the owner's terminal on a machine, and signing in to an agent there: [28-cloud-sign-in.md](28-cloud-sign-in.md).

## As built

The code is in `apps/cloud`. The HTTP contract is `CLOUD_ROUTES` in `packages/schema/src/cloud.ts`.

- One object class, `HatchlingAgent`, is both the identity and the owner of the machine. A second object, `Hub`, holds the vault, the nudge sockets for the whole workspace, and the chat channels ([23-channels.md](23-channels.md)).
- The daemon keeps a nudge socket open while Opal runs and pulls an inbox the moment it is nudged. The minute pull stays as the floor.
- A run is a detached agent process in the machine. The object watches it from 10-second ticks, so a run survives the object leaving memory.
- Inside the machine the worker is `http://egg.internal/h/<id>/`: `model/*`, `propose`, `approval`, `memory`, `supervise`. No public route reaches these.
- Tokens are counted with Budget off too, for Usage. Budget tokens are new input, cache writes and output. Cache reads are not counted. The call that crosses the budget is the last one.
- Schedules are wall-clock time in the zone the local half sends as `X-Egg-Timezone` on provision. Without it, UTC. Each routine has its own scheduled callback; a one-off remembers it ran, so it never fires twice.
- The screen: the object answers the upgrade at once and wakes the machine behind it, like the terminal. Then it runs a bash bridge (`/dev/tcp` to 5900 to control, 5901 to watch) with piped input and output, and joins those to the socket. Proven inside a machine on 2026-11-25: the full VNC handshake and a compressed frame through the bridge, open until the viewer left. Not yet proven through a deployed worker.
- A proposal's first risk is set by the object. A run can raise it to `ask`, never lower it.
- Every new instance of the object re-arms the machine's keep-alive in its constructor and makes sure housekeeping is scheduled. Cloudflare stops a machine shortly after its object goes quiet unless the instance now in memory has set that timer, so without this any request, even one that only reads the state, ends with the machine stopped and its unsaved work lost. Found on the real platform; it cannot be seen with a fake.
- A machine records which files it was built from. One that was running while a newer worker was deployed is brought up to date in place on its next wake, with the same build script, so nothing the assistant installed is lost.
- The build is resumable: the script runs on its own inside the machine, so it survives the object leaving memory, and a second wake joins the build under way. A failed build puts its log in the activity log and is tried again from the start.
- The worker uses the Container API directly for everything: commands, files (through `cat` and `stat`), backups. It does not use the Sandbox SDK, whose helper binary only ships inside a Docker image.
- Teaching: `POST /h/:id/teach` starts and stops a lesson, `GET` reads the steps so far. In the machine, `egg-teach` starts `egg-lesson.mjs record`, which attaches to Chromium on port 9222 like the agent's browser tools, puts `lesson-page.js` into every page and writes `/workspace/.egg/teach/steps.json`. At each run the worker writes every taught routine to `/workspace/.egg/lessons/<routine>.json`, and the agent plays one with `egg-replay <routine> [--from N]`. Proven on 2026-11-25 against a real Chrome on the owner's Mac: recording, playback, stopping at a step that no longer fits and carrying on after it, and a password never kept (`EGG_BROWSER_TEST=1 pnpm --filter @egg/cloud test`).
- Proven on Cloudflare on 2026-11-24, in the owner's account: the deploy with no Docker, the worker's routes and token check, a machine building itself from the plain image (Debian packages, desktop, Chromium, the agent CLI, the `egg` user), commands through the terminal route, the first snapshot, and a full sleep and wake: the machine stayed up while its state was read every minute, saved a workspace backup and a snapshot and slept by itself after ten idle minutes, then woke in under two seconds with its workspace and its home folder intact.
- Proven on 2026-11-24 with the OpenAI key from the owner's settings, sent by the app's own path: an assistant built its machine from a fresh image, ran OpenAI's agent through the worker, wrote a file, proposed it and a finding into its inbox, was blocked from a host off its allow list, and finished with its tokens counted against its budget.
- Proven on 2026-11-24, in the app in Chrome 158 against the owner's worker: the live terminal on a machine built from a fresh image, typing, a prompt that waits for an answer, resize reaching the machine (105 columns), colour in light and dark, and both sign-ins reaching the point where they wait for the owner (Claude's link and code prompt, ChatGPT's link and one-time code), from an assistant kept off the internet.
- Proven on 2026-11-25: Claude Code 2.1.331 started with a stand-in token sends it as a bearer to the address it is given, with no key and with its OAuth capability, which is what the worker swaps. In the app in Chrome 158: the token command running in Settings, a made-up token picked off the screen across a line break, kept, and held by the owner's worker. An assistant with no agent chosen then picked Claude by token, and its run reached Anthropic with the token the worker held: the answer was "401 OAuth access token is invalid", the right one for a made-up token. Removing the token in Settings removed it from the worker.
- Not proven: a real token, which only the owner can make. So the last step, Anthropic accepting it for a cloud run, is still to be seen, as is the browser handing the approval back to the token command on its own.
- Not proven: a sign-in carried through, and a run paid for by one. Both need the owner's own account. Bringing a running machine up to date in place has only run in tests.
- Not yet proven on Cloudflare: teaching beyond its routes answering on the deployed worker (2026-11-25): a machine's one-time rebuild for Playwright, the recorder beside the live screen, and a run playing a lesson. Also a run with Claude by key (no Anthropic key was available), the Set up button against a new account (the script it runs was proven from a terminal), the desktop stream, Chromium behind the worker's HTTPS interception, and the local half applying a real inbox.

## Limitations

- **Blocked sites.** Some sites block cloud addresses. The local half handles those tasks.
- **The screen.** The desktop stream has to be built and maintained as part of the machine's build script.
- **Snapshots are beta.** If they prove unreliable, the workspace backup plus reinstalling on wake is the floor.

## Alternative, not chosen

Anthropic's managed agents provide a hosted sandbox with scheduling, budgets and an event log, and would be less to build. They are not chosen because the owner wants the full computer with a screen in their own account. They could sit behind the same inbox later.
