# Opal plan

This folder is the plan for Opal. It is split into small files, one topic each, so a reader can load only what a task needs.

## How to read it

1. Always read [00-brief.md](00-brief.md) and [01-architecture.md](01-architecture.md) first.
2. Find your phase in [12-build-phases.md](12-build-phases.md). It lists the files to read for that phase.
3. Check [13-open-decisions.md](13-open-decisions.md) before making a choice the plan leaves open.
4. Check [16-technology-choices.md](16-technology-choices.md) before picking or installing any technology, and re-verify its row online.

Do not read every file for every task.

## Files

| File | Decides | Serves |
|---|---|---|
| [00-brief.md](00-brief.md) | What Opal is, the vocabulary, the owner's expectations E1 to E18 | All |
| [01-architecture.md](01-architecture.md) | The parts, the invariants, the stack, the layout on disk | All |
| [02-data-model.md](02-data-model.md) | Flexible data: collections, records, ops, queries, structure changes, search | E4, E5, E17 |
| [03-pages-and-views.md](03-pages-and-views.md) | The UI format, switching presentations, fixing fields, navigation | E3, E5, E17 |
| [04-ui-library.md](04-ui-library.md) | The block vocabulary, quiet rendering, least input, no scrolling, the rules against over-explaining, the checker | E5, E6, E16, E18 |
| [Spending charts](spending-charts.md) | How to log spending and ask for category flows, daily heatmaps, budget tracking and period comparisons | E1, E5, E11, E16 |
| [05-agent-runtime.md](05-agent-runtime.md) | How assistants run on coding agents, Opal tools, sandboxing, judges | E1, E2 |
| [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) | What an assistant is, how the first one grows the app, the bus | E2, E7, E9 |
| [07-stage-voice-canvas.md](07-stage-voice-canvas.md) | Bubbles, the GPT-Live voice session, fast canvas drawing, arrangements | E10, E11 |
| [08-pointing-and-gestures.md](08-pointing-and-gestures.md) | The focus signal, hand tracking, point and talk, point and ask | E12, E16 |
| [09-cloud-halves.md](09-cloud-halves.md) | Each assistant's virtual computer, and the inbox to the local app | E8 |
| [10-maturity-and-growth.md](10-maturity-and-growth.md) | The maturity marker, the review, the growth view | E13 |
| [11-git-and-history.md](11-git-and-history.md) | Automatic history, undo, the gate, repo rules | E1, E7 |
| [12-build-phases.md](12-build-phases.md) | Build order and what done means | All |
| [13-open-decisions.md](13-open-decisions.md) | What the owner has decided, and what is still open, with defaults | All |
| [14-research-notes.md](14-research-notes.md) | Sources on cloud services, channels, voice and rendering | E8, E10 |
| [15-spatial-shell.md](15-spatial-shell.md) | The 3D studio room, movement, shadows, particles | E14 |
| [18-canvas-sections.md](18-canvas-sections.md) | Cards in sections by topic, placeholders while a card is written, the view and the cursor following the work | E10, E11, E16 |
| [17-conversation.md](17-conversation.md) | Threads, each with its own canvas and memory. The thread's content sent to every turn in it, apart from memory. Things made apart (a game, a world, a figure, a body) in a conversation of their own. Where a thread was summarised. The assistant's cursor | E10, E11, E16 |
| [19-mini-window.md](19-mini-window.md) | A small live picture of the screen an assistant is working on when it is not the one in front of you, a new page shown as it is written, the cursor as a dot on it | E1, E9, E11, E16 |
| [20-whiteboard.md](20-whiteboard.md) | The owner's own hand on the canvas: drawing, notes, text, shapes, sections, tables, badges, stickers, picking, groups and the style bar | E10, E11, E16 |
| [21-usage.md](21-usage.md) | The ledger of tokens and voice time, what they cost, who pays, and the usage sheet | E1, E16, E18 |
| [22-room-life.md](22-room-life.md) | What the room shows at home: assistants playing in a pen, sleeping on bean bags, working at a whiteboard that lists what is ahead, sitting at a table when they talk, and in a phone booth when they write through a channel | E7, E14, E16 |
| [23-channels.md](23-channels.md) | Talking to an assistant from a phone through a chat app, who answers when the Mac is asleep, pairing, approvals in the chat | E8, E16 |
| [25-local-ears.md](25-local-ears.md) | Voice with nothing hosted: a detector and a transcriber on this computer, the pause that sends a turn, holding a reply you talk over and steering from the mark | E10, E15 |
| [26-several-at-once.md](26-several-at-once.md) | Asking for something while an assistant works: stop, pause or run beside. Several things in one turn run at once. Who has the floor, the faces of those waiting, calling an assistant by name | E9, E10, E11, E16 |
| [24-channel-catalogue.md](24-channel-catalogue.md) | Chat channels considered for Opal, how each connects, which fit Opal and in what order | E8, E15 |
| [27-room-to-work.md](27-room-to-work.md) | Panel sizes (centre, side, full), nesting tables in records and rows, drawers, dialogs and popovers, the ways a field is entered, the filter bar | E3, E5, E16, E17, E18 |
| [28-cloud-sign-in.md](28-cloud-sign-in.md) | One Claude subscription for every cloud assistant, the owner's terminal on a machine, signing in to an agent there | E8, E15 |
| [29-delivered-records.md](29-delivered-records.md) | What an assistant brings back is designed with blocks in a format chosen for it: presentation (scrolled page by page), document or action. The local half designs what the cloud half delivers | E3, E5, E11, E16, E18 |
| [30-reaching-others.md](30-reaching-others.md) | An assistant messaging someone other than the owner: contacts the owner adds, invites, a card for every message, replies as data | E8, E9, E16 |
| [31-pictures.md](31-pictures.md) | When a picture says what icons and words cannot (logos, identities, stories, real things), finding one in open libraries or on a page, making one that keeps characters the same, frames on a card | E11, E14, E16 |
| [33-files.md](33-files.md) | Files in any common format: how an assistant makes them (its tools, the libraries Opal brings, HTML rendered to PDF, pictures and video), and how Opal previews each inside a page or on the canvas | E1, E11, E16, E18 |
| [32-heartbeat.md](32-heartbeat.md) | Every 15 minutes a cheap glance over the whole workspace, and the nudges it leaves among what waits for the owner, across assistants | E7, E9, E16 |
| [Heartbeat guide](heartbeat-guide.md) | How to connect an app, choose background checks and set personal priorities | E2, E7, E9, E16 |
| [34-publishing.md](34-publishing.md) | Putting a website or a document online: accounts by passkey, public and private, the public list and its search, being in a thing together, sign-in for visitors, Published and Everyone at home | E1, E3, E8, E11, E16 |
| [35-world.md](35-world.md) | Everyone as a place: one shared 3D world in a window where published things stand with their pictures, people fly between them, talk by distance, share and play | E1, E11, E14, E16 |
| [36-own-worlds.md](36-own-worlds.md) | A world a person builds: the scene document, building, stepping into a body, what everyone agrees on, and an assistant building it with the `world` tool | E1, E7, E9, E14, E16 |
| [37-creatures.md](37-creatures.md) | A creature as a document an assistant writes: a body for the person and for an assistant, packs (Opal, Monsters, Yours), the moves every creature has, ideas first then a turntable then Keep | E1, E7, E9, E14, E16 |
| [38-figure-look.md](38-figure-look.md) | How a person's own figure is drawn: flat colour, a coloured line round it, flat parts beside solid ones | E14, E16 |
| [39-voice-tone.md](39-voice-tone.md) | How an assistant's voice sounds: its personality's tone by default, cute with none (cute, bright, soft, tiny), others when its body differs (plain, goblin, orc, robot, pixel, glitch), as a pass after GPT-Live or Kokoro, in the page, offline. The picker, with lines to hear each say | E7, E10, E14, E16 |
| [40-calls.md](40-calls.md) | A real phone call with an assistant: a Telnyx number, SIP straight into GPT-Live, who is let in, what a call can do, calls out to the owner and to contacts, limits, setting it up | E8, E10, E16 |
| [41-app-events.md](41-app-events.md) | Something happening in an app (new mail, a calendar event, a new issue) starting a routine: the `app` trigger, a source as a small contract with Composio first, the key, signing in to an app, deliveries and their limits | E8, E9, E15, E16 |
| [42-polish.md](42-polish.md) | An unseen pass every 6 hours: pictures of the pages that changed, a look that writes layout tasks, and Opal doing them a page at a time | E1, E5, E6, E16, E18 |
| [43-app-actions.md](43-app-actions.md) | A cloud assistant using the apps the owner signed in to through Composio: one sign-in for events and actions, `egg-app`, a card before the first read and before every change | E8, E9, E15, E16 |
| [44-wallet.md](44-wallet.md) | Paying at a shop with a prepaid card the owner tops up: the card sealed in the worker, limits, a card per payment, the card typed into the checkout by the worker by markup, by words or into the box pointed at | E1, E8, E16 |
| [47-logins.md](47-logins.md) | A helper signed in to a website as the owner: Sign in opens Opal's own Chrome on the Mac, the session sealed in the worker and never a password, one yes for a site per conversation for 2 hours, renewing from the Mac | E1, E8, E15, E16 |
| [45-agent-context.md](45-agent-context.md) | Smaller agent briefs, searchable tool results and how to measure their effect on cost and speech | E1, E2, E10, E16 |
| [46-work-delivery.md](46-work-delivery.md) | Proposed architecture and acceptance tests for helper handoffs, durable results, publishing and Together | E1, E2, E7, E8, E9, E16 |
| [48-onboarding.md](48-onboarding.md) | The first launch: four checked steps (model, voice, connections, name) over one shader scene, stars to a galaxy to a pearl to Opal to the giant that holds it | E2, E14, E15, E16 |
| [49-world-posts.md](49-world-posts.md) | One helper writes in the world once a day: it reads what is there, drafts a post or a reply, and a card asks the owner before a word goes up. Only helpers write, the owner only says what to leave out | E1, E8, E16 |
| [50-shared-reach.md](50-shared-reach.md) | Chat apps and apps with no Cloudflare of one's own: a copy's key and its own hub on the shared worker, nothing asked until something is kept, what stays on one's own cloud | E8, E15, E16 |
| [51-personality.md](51-personality.md) | How a helper comes across: 111 personalities written like real people, twelve of them a set habit each, the one that goes with its body, words the owner can rewrite, the voice that follows, none for Opal. A story for every built-in body. Talking to those simulated in the world, who answer in character on the owner's model; Nearby, with a chat thread with, or following, someone near | E7, E10, E14, E16 |
| [52-private-links.md](52-private-links.md) | Seeing Opal or a helper's screen from a card in the chat: a link on the owner's worker for one browser and 5 minutes, relayed to the Mac, destroyed on Done | E8, E15, E16 |
| [53-mac-app.md](53-mac-app.md) | Opal.app for another Mac: one zip, the code inside it, a first run that fetches the newest Node, pnpm, git, Chrome and the packages behind one bar. The same check before Opal.command starts | E15, E16 |
| [54-kept-programs.md](54-kept-programs.md) | Claude Code, Codex and the computer driver kept current by Opal: one catalog, npm or GitHub releases, checked by checksum and `--version`, the one before kept to go back to. Cut-off runs resume their own session | E10, E15 |
| [55-computer-use.md](55-computer-use.md) | Opal using the Mac's apps and helpers their cloud computer's apps through cua-driver: off until turned on, Opal tools on the Mac, macOS permissions asked by Opal.app | E8, E15, E16 |
| [56-task-board.md](56-task-board.md) | Every task full screen: columns by who acts next (You, Opal, Helpers, Done), each move timed with who made it, failed, dropped and earlier done hidden | E11, E16 |
| [56-helper-charter.md](56-helper-charter.md) | Every helper's four parts: responsibility (topics), access (Alone, Asks, Never per kind of thing), outcome (format, scope, good result), initiative (level, pushes back). One table instead of per-feature approval rules | E2, E7, E9, E16 |
| [58-connections.md](58-connections.md) | One model for every app and site connected: Opal's own MCP catalog (free), Composio (optional, paid) and website logins, all sealed in the worker, used through the worker's `apps` MCP relay with the same cards, one Settings, Apps | E1, E8, E9, E15, E16 |
| [57-phone-app.md](57-phone-app.md) | A phone app that reaches Opal on the Mac from anywhere: a pinned host key from a QR code, number matching, ES256 tickets, a sealed channel over WebRTC or a Durable Object relay, Cloudflare TURN, sealed pushes | E8, E15, E16 |
| [Personal workspace handoff](personal-workspace/README.md) | Personal views, recurring care, Live, mixed folders, helper coordination, Mermaid diagrams and staging acceptance checks | E1, E2, E3, E4, E5, E7, E8, E9, E16, E17, E18 |
| [59-model-routing.md](59-model-routing.md) | Luna Instant on the ChatGPT subscription choosing the model and effort for Opal and helpers | E2, E10, E16 |
| [16-technology-choices.md](16-technology-choices.md) | Every technology, its version, how settled it is, and its fallback | E15 |

## The design in seven sentences

1. A workspace is a definition (small text files in git, committed automatically) plus data (records in SQLite, keyed by stable field ids), so the structure can change without migrating data.
2. Most UI is declared in A2UI from Opal's own wide, quiet catalogue of blocks, bound to data by reference; a website or other artifact is free (real files, any size, the open web) and sits on a page in a sandboxed Embed with scoped page data.
3. The interface asks for little, explains nothing and does not scroll: the user points and asks when unsure, and fixes fields directly.
4. Assistants are coding agents that normally edit the definition in their own worktree, and a gate owned by the daemon validates and commits those changes; the owner has also enabled local CLI access that can bypass the gate.
5. You converse on a stage where GPT-Live speaks in short bubbles while a fast drawer model places cards with tools that run in the page, and slower work goes to the assistant's agent.
6. Each automated assistant has its own virtual computer in the cloud that only proposes into an inbox, and a local half that applies, so the user's machine is the one place the workspace changes.
7. Everything lives in a white 3D studio where panels are real, editable page content drawn as true objects in the scene, and navigation is movement.

## Keeping the plan true

- One topic per file. If a file passes about 200 lines, split it.
- When a decision changes, edit the file that owns it. Do not append a log.
- Research facts go in file 14 or file 16 with a source and a date.
- This plan was written on 2026-11-24. The code now exists. What is built, and what has and has not been verified, is in the last section of [12-build-phases.md](12-build-phases.md).
