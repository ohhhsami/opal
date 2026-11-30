# 12 Build phases

What this file decides: the order to build in, and what "done" means for each phase. Each phase ends with something the owner can use. Do not start a phase by reading the whole plan: read [00-brief.md](00-brief.md), [01-architecture.md](01-architecture.md), and the files listed for that phase.

## Phase 0: Spikes

Three short experiments that settle the riskiest questions before anything depends on them. The code is throwaway. The result of each is written back into the plan file that owns the question.

| Spike | Proves | Read |
|---|---|---|
| Shell | With HTML-in-Canvas on the WebGPU renderer: an editable panel in the 3D room is sharp at rest, takes clicks and typed input correctly after it has moved, casts a real shadow, and travels in and out smoothly with particles at 60 frames per second. Then the same on the CSS 3D fallback, and the flat fallback | [15](15-spatial-shell.md), [16](16-technology-choices.md) |
| Voice and canvas | A GPT-Live session created through the daemon, and three tools that run in the page. Say "put three notes about my week" and they appear while it talks. Measure the latency targets in file 07, confirm the facts marked unconfirmed in file 14, and settle the delegation mode | [07](07-stage-voice-canvas.md), [14](14-research-notes.md) |
| Gate | The structured Egg file tools edit a definition in a worktree. The daemon validates, commits with trailers and merges. A bad edit is rejected with errors. The owner's local CLI is a deliberate bypass and is outside this gate | [11](11-git-and-history.md), [05](05-agent-runtime.md) |

## Phase 1: The spine

Read: [02](02-data-model.md), [03](03-pages-and-views.md), [04](04-ui-library.md), [05](05-agent-runtime.md), [11](11-git-and-history.md), [15](15-spatial-shell.md).

Build:
- The daemon, the egg folder, setup.
- Data: records, ops, journal, undo, search.
- Definition: loader, checker, the gate, commits, the timeline, revert.
- About 30 blocks: the text blocks, the common fields, table, cards, board, calendar, list, stat-row, record-page, quick-add, form, filter-bar, page, section, columns, the navigation blocks, activity-line, ask, proposal-card.
- Editing in place and the insert menu.
- The field menu: rename, change type, split, merge, with preview and one-step undo.
- The fit check: every page fits its panel, and overflow becomes tabs or steps.
- Navigation tree, breadcrumbs, search palette.
- Shell version one: the room, the egg, travel in and out.
- The first hatchling over typed chat, on Claude through the Agent SDK.

Done when, starting from an empty egg:
1. Typing "help me track my freelance projects and invoices" produces collections, a home page and a way to add records.
2. The owner renames a label by clicking it.
3. One view switches from table to board to calendar and the data does not change.
4. A hatchling's change is undone from the timeline in one step.
5. A deliberately invalid page from the hatchling is rejected with errors, and the hatchling fixes it.
6. The owner splits a name field into two and merges them back, seeing a preview each time, and undo restores the original.
7. No page the hatchling built scrolls, and none contains explanatory text.
8. Adding a record takes one typed line.

## Phase 2: The stage

Read: [07](07-stage-voice-canvas.md), [08](08-pointing-and-gestures.md) (the focus signal only).

Build:
- The voice session, bubbles, the canvas and its cards.
- Placement without coordinates. Context push.
- Handing work to the thinker, with the activity line.
- The answer, plan and interview arrangements.
- Promoting a card into the app.
- The focus signal from mouse and keyboard, with `fill_field` and `select_option`.

Done when:
1. In a spoken conversation the hatchling places at least three cards while speaking in short bubbles.
2. A plan is approved by voice or click and the app grows.
3. Hovering a field and saying a value fills it. Hovering anything and asking "what is this?" gets a one-sentence answer.
4. A chart card is promoted onto the home page.

## Phase 3: Hatchlings and growth

Read: [06](06-hatchlings-and-stork.md), [10](10-maturity-and-growth.md), the judges section of [05](05-agent-runtime.md).

Build:
- The stork and the arrival card.
- The local scheduler.
- The tidier, the analyst and the reviewer.
- Proposals and approvals.
- Judges.
- Growth records, markers and the growth view.
- House rules.

Done when:
1. A plan brings a tidier through the stork, after approval.
2. The tidier proposes merging duplicates as a preview the owner accepts.
3. Every module and hatchling shows a marker.
4. The owner declines a growth idea, and the next review does not suggest it again.

## Phase 4: Cloud halves

Read: [09](09-cloud-halves.md), [14](14-research-notes.md).

Build:
- The worker, one Durable Object per hatchling, the digest, the inbox.
- The virtual computer: base image, terminal, files, installs, snapshots and workspace backup.
- Chromium inside the computer with lasting sign-ins, and the screen stream with take-over.
- The Library view, the activity log, approvals, the vault.
- The researcher and the grounder.
- Budgets.

Build it in that order. A hatchling with a terminal and files is useful before the screen stream exists.

Done when:
1. With the app closed overnight, a researcher runs on its own computer.
2. A tool the hatchling installed yesterday is still there today.
3. The owner watches the hatchling's screen, takes over to sign in to a site, and the sign-in is still there on the next run.
4. On the next launch its findings, files and proposals appear, with sources.
5. A proposal made against an old definition is handled as stale.
6. With Budget on in Settings, a run that hits its budget stops and says so. With it off (the default), nothing is stopped for cost.

## Phase 5: Hands

Read: [08](08-pointing-and-gestures.md).

Done when:
1. From a normal sitting distance, pointing at a field shows the right target chip nine times out of ten.
2. Saying a value fills the pointed field.
3. A fist pans the canvas and two fists zoom it.
4. Gesture tests pass with the fake-hand driver.

## Phase 6: Breadth

- The remaining blocks: sheet, deck, folder pages, timeline, gallery, chart.
- The remaining structure changes: options into their own collection, merging collections.
- More agents, through the Agent Client Protocol.
- The 3D icon set, particle tuning, the arrival and growth moments.
- The Electron wrapper.
- Building a growth path on a branch and previewing it.

Items here can be pulled earlier if the owner wants them sooner. None of them changes the design of earlier phases.

## Phase 7: Channels

Read [23-channels.md](23-channels.md), [24-channel-catalogue.md](24-channel-catalogue.md) and [09-cloud-halves.md](09-cloud-halves.md). Telegram is built, 2026-11-26, and proven by tests and in the app against a stand-in cloud. It has not met Telegram or the deployed worker: see the last section of file 23.

- The adapter shape, pairing and chat state in `Hub`, and Settings, Channels.
- Telegram, by webhook.
- A cloud half for the first hatchling, with the digest the owner allows.
- Awake: the message goes down the nudge socket and the local first hatchling answers. Asleep: the cloud half answers and proposes.
- The message after the local half acknowledges. Approvals as buttons.
- Email, Slack, Microsoft Teams, Google Chat, LINE and SMS: built 2026-11-26, proven by tests and against a stand-in cloud, not against the platforms.
- Then the next fit A channels, in the order of file 24, from WhatsApp on.
- Messaging other people ([30-reaching-others.md](30-reaching-others.md)): built 2026-11-30, proven by tests and against a stand-in cloud, not against the platforms.

Done when, with a real bot: a message is answered with Egg closed, its change is in the egg after Egg opens, and the chat is told. A message from an unpaired chat gets nothing.

## In every phase

- The checker, the gate and the ops endpoint have tests before anything depends on them.
- The flat fallback of the shell keeps working.
- When a decision changes, the plan file that owns it is updated in the same change.

## State of the build

As of 2026-11-27. "Verified" means run for real, not only tested with stand-ins.

| Phase | Built | Verified | Not verified |
|---|---|---|---|
| 0 Spikes | Shell and gate, as part of the real code | HTML-in-Canvas in Chrome 158. The gate, with a scripted agent and with Claude | Voice latency targets: no OpenAI key was available |
| 1 Spine | All of it. 81 blocks | Criteria 1 to 8. Criterion 1 with real Claude: an empty egg became three collections, five views and four pages in 95 seconds | Meaning search is not built: search is keyword only |
| 2 Stage | Bubbles, canvas, placement, arrangements, page tools, promotion, focus signal, the GPT-Live engine | Typed turns end to end with Claude: plan cards, a choice card, the build. Engine and tools against a fake connection | Everything spoken: no session has run against GPT-Live. A real offer reached OpenAI on 2026-11-24 and was refused for lack of credits, so the request shape is accepted up to billing |
| 2 The hatchling's cursor | Metaball cursor, 19 shapes, targets from run events | Every shape looked at in Chrome 158, light and dark. A real Claude run: the cursor left the talk line for the Projects view while it edited that collection, then came home | Several hatchlings at once. Record and stage targets by eye. Frame rate was not measured |
| 2 Threads, rail, cards | Threads with their own canvas and memory, the navigation rail, points on cards, the no-emoji rules, Fluent icons | In Chrome 158: the rail, thread list and switching, points cards, a record panel's buttons under real mouse input, pinch on canvas and page. Unit tests for threads, text rules and placement | The summarised marker has only been placed by a test, never by a real agent compacting. The new voice rules (build, do not narrate) have not been heard in a real voice session |
| 2 Canvas sections | Sections by topic, placeholders from the first moment a card is written, the view following what is drawn and what is said, the cursor staying with its card | Real runs of the first hatchling in Chrome 158: placeholders, two sections, the named card lit, the cursor through two drags. Unit tests for the layout, the matcher and the half-written input | Dark mode by eye, many sections, dragged cards with new arrivals, the voice drawer |
| 2 The mini window | A live picture, at the lower left, of the screen a hatchling works on when it is not in front of you. A new page or collection shown as it is written, block by block. The cursor as a dot on it | Real runs of the first hatchling in Chrome 158 with the canvas open: a new collection, a new page filling in, an edit, three records added to an existing page, pressing it to go there. Unit tests for the half-written file, the drafts and the choice of screen | Codex's `apply_patch` diffs emit the draft events, verified in a real Codex run on 2026-11-30, though not yet with the canvas open. Several hatchlings off screen at once, a record target by eye, dark mode by eye |
| 2 Whiteboard and creatures | The owner's tools on the canvas: pen, marker, arrow, eraser, notes put down where clicked and tinted, six colours, Space to pan, Escape to Move, picking by click, Shift and box, moving, recolouring, copying, removing and scaling what is picked, undo line, cards kept where dragged. Lines kept per conversation. The owner chooses each hatchling's creature | In Chrome on staging, 2026-11-25: pen, marker and colour, erasing a line, a note typed into at once, a card dragged by its grip and still there after a reload, ink back after a reload and inside Fit all, the first hatchling changed from fox to penguin in Settings and in the room, an arrow, an amber note, Escape back to Move, a box around an arrow, a note added with Shift, both moved and turned blue, the arrow scaled, both copied with ⌘D and the copies deleted, all still so after a reload. Unit tests for paths, arrows, erasing, bounds, the stored lines and what the voice is told | Space and middle-button panning by hand, dark mode by eye, touch and pen pressure, another device seeing a line live, the voice and agents knowing what was drawn |
| 2 Whiteboard things and nesting | Text, shapes, sections that carry what is inside, tables, numbered badges, icon stickers. Groups picked whole, a double-click one level in, Escape back out. The bar over a picked set, and the look of the next thing beside the tool column | In Chrome on staging, 2026-11-25: a section dragged out and named, text, a shape, two badges, a sticker and a table put in and typed into (Tab between cells), the section moved with all of it, text and shape grouped, a click picking both, a double-click picking the shape alone, Escape back to both, the group made larger, solid and blue from the bar. Unit tests for making, tables, sections, picking inside a section and groups | Resizing a picked set with things in it by hand, dark mode, touch, the table's + and × by hand, two devices at once, a sticker's icon changed from the bar |
| 2 Whiteboard resizing, sticky notes and looks | Eight handles, each side and corner on its own, Shift for proportions, round things kept round, words wrapping or growing. The sticky note. Ten colours, eight shapes, outlines, broken lines, arrow heads, faces and marks, 44 icons, each from the bar ([20-whiteboard.md](20-whiteboard.md)) | In Chrome, 2026-11-26, light: a note typed into at once, made wider by its side, taller by its foot and larger by a corner out of proportion, then pink; a badge resized from its corner with the badge tool still in hand, its number growing; a shape made a hexagon with a dashed 4 px outline; a sticker; a dotted arrow with two heads; all of it still there after a reload. The sticky note seen in dark. Unit tests for every handle, each kind's resize, restyling, the schema, shape paths and arrow heads | Words alone resized by hand, Shift by hand, a mixed set resized by hand, the table's header toggle, faces and marks by hand, the fill of a badge, sticker and section by hand, touch, two devices at once |
| 2 Home, growth view, redo | Home as the room with a tile per module showing what wants the user now (asks, to do, ideas) and quick actions, checked in staging on 2026-11-25 (done check, an inline quick add), modules opening on their overview, hatchlings that talk when picked, search that finds mid-word text and keeps what it opens, the growth view as stage, what the next stage takes, and ideas, redo on the timeline | On 2026-11-25 in staging, with a seeded egg: the rail, a module overview, talking to a named hatchling, search to a hatchling and to the timeline, the growth view, undo then redo of a record. Tests for redo of data, definition and structure changes | The tile row against a room with many modules. Redo of a hatchling run by hand. Nothing on the eggs in use |
| 3 Look first, then grow | The first hatchling looks at the map before acting, does small growth unasked, and offers bigger growth with `offer`: a choice card that waits for nobody and starts the picked task as a new turn. Life questions go from the drawer to the thinker | Offers with a scripted agent: card, Not now, pick starts the task, survives the run, dropped on a new thread | Not yet with real Claude in the egg in use: whether it now offers, and how often |
| What waits, taken back | After each exchange a small model reads the talk since the waiting proposals and offers were raised, and takes back what the user has talked past ([17-conversation.md](17-conversation.md)) | By tests with a scripted reader: one taken back and another kept, nothing read before the user speaks or twice, kept when the reader fails or rambles, an offer taken back (`apps/daemon/test/withdraw.test.ts`). Once by hand against Haiku 5.5 through the Claude driver, 2026-11-26: of three waiting it named the one the user had moved on from, in 6 seconds, for under a fifth of a cent | In the running app with a real conversation. How often it is right over many talks. Agents other than Claude |
| 3 Hatchlings and growth | Stork, arrival card, scheduler, proposals, judges, growth review and view, house rules in the brief, the stork's visit at home (fly in, drop, hatch) | Stork, proposals, growth and declined paths, with a scripted agent. The stork's visit in the room demo, by eye, and its timeline and hold in unit tests | Tidier, analyst and judges against real models. House-rule flags at the gate are not built. The visit after a real approval in the app |
| 4 Cloud halves | The worker, the per-hatchling object, inbox, budget, approvals, vault, the machine that builds itself from a plain image, the local half, the screen proxy and viewer, the live terminal and sign-in, one Claude subscription token for every hatchling, a one-command deploy, the local half handing its cloud half a task from a conversation, the owner's decisions acknowledged to the cloud half, a fresh digest with the files a hatchling may change, keeper scope cards, letting a hatchling go (2026-11-26) | 89 worker tests. Deployed to the owner's Cloudflare account on 2026-11-24 with no Docker: routes and token, a machine building itself, terminal commands, snapshots, and a full sleep and wake with files intact. The local half against a fake worker, the screen proxy against a fake VNC server. On 2026-11-25 the screen through the deployed worker showed a real desktop and was then cut about two seconds in; the bridge that replaces that path is proven inside a machine, not yet through a deployed worker | The 2026-11-26 links (a task from a conversation, decisions, the fresh digest, letting go) are proven only against a fake worker. Reading the web from this computer is proven only by tests of the rules, not with a real run. A cloud run with Claude, the Set up button against a new account, the desktop stream through the new bridge (needs a deploy), Chromium behind interception, the local half applying a real inbox. A real cloud run with OpenAI's agent is proven, and so is the live terminal in the app up to each sign-in's prompt. A sign-in carried through, and a run paid for by one, need the owner's account. The subscription token path is proven up to Anthropic refusing a made-up token; a real one needs the owner |
| 5 Hands | The whole pipeline, the overlay, the fake-hand driver, wiring to the focus signal and the canvas | Criterion 4: gesture tests with the fake-hand driver. MediaPipe loads and runs from local files | A real hand in front of a real camera: criteria 1 to 3. The hands sheet was checked with a fake camera and the fake-hand driver only |
| 6 Breadth | Sheet, deck, folder pages, timeline, gallery, chart. Options into a collection, merging collections. The ACP driver, with Codex selectable in Settings. The Electron wrapper | Blocks in a browser. The ACP driver against a fake agent. Codex adapter and Egg tools. On 2026-11-30 the real driver passed. With a local model stub, median time to first reply was 0.62 s warm and 2.52 s cold across three follow-ups each | A whole hatchling turn on Codex in the app, plus Gemini CLI and opencode. The Electron wrapper has not been started. The 3D icon set is procedural stand-ins. Growth paths on a branch are not built |
| 6 Teaching | Teach on a routine: the owner shows it on the hatchling's cloud screen, the steps are noted in plain words, reworded and saved with dos and donts, and runs play them back with Playwright, thinking only at a step that fails | The recorder and the playback against a real Chrome, 2026-11-25. In the app in Chrome, against a stand-in cloud: Teach, steps arriving, Done, rewording a step, Do and Don't, saved to the hatchling file. Worker and daemon tests | On Cloudflare: the screen with the recorder running, and a real run playing a lesson and taking over a failed step |
| Usage | The ledger, prices, the report, and the usage sheet in the top bar ([21-usage.md](21-usage.md)) | 2026-11-25: ledger, periods, sharing between modules and a run's attribution, with a scripted agent. The sheet in a browser with sample rows: Day, Week, Month and all three breakdowns | Real figures from Claude, from a voice session and from the drawer. Whether the drawer's completion carries its usage, which the Live guide implies and does not show. Cloud halves have no price |
| The room's life | The pen and its games, the nest, the whiteboard, talk tables, hatchlings without shells, a TV and console for each computer at work, more boards to the right and tables to the left with the camera fitting them, talking with the hands, playing with a pad ([22-room-life.md](22-room-life.md)) | 2026-11-25, in Chrome on the CSS 3D path, light, dark and narrow: play, a nap, a talk between two with its table, the board's lines from real routines, a line pointed at. The life itself by tests: no two ever overlap, the game changes every few minutes. 2026-11-26, in the shell demo: each gait frame by frame, a fox on its step writing at the board and looking round; the gaits and the round at the board by tests. 2026-11-27, in the shell demo with a stand-in desktop for the live picture: two TVs with pictures and their hatchlings sat at them, a second board summoned by lines, two boards with a worker under each end, three tables stepping left with the camera panned and drawn back; the pad held by every kind and the hand gestures at a table, close up. By tests: the layout as it fills, its ceilings, the lines dealt to boards, sitting at a TV, everyone reaching a seat at two and three tables, the daemon listing a computer at work | A real computer's screen on a TV, which needs a cloud hatchling at work. The HTML-in-Canvas path. A real agent's run walking one to the board: seen only in the shell demo. Smoothness at 30 frames a second, judged by eye in a throttled pane |
| Pins | Pinning a page to the top of the rail, by the owner without limit and by hatchlings up to three between them, pins that go after their day, the count of pages opened, the `pin` tool and the first hatchling's daily look ([03-pages-and-views.md](03-pages-and-views.md)) | 2026-11-25: the limits, the owner's say over a hatchling's pin, expiry, a keeper's reach and the look, with a scripted agent. In a browser on a staging egg, light, dark and narrow: pinning from the rail, a hatchling's pin with its reason, taking it off, visits counted, a record pinned from its page and opened from the rail | The look with a real agent: whether it pins sensibly and stays quiet. A hatchling whose runs happen in the cloud cannot pin: only local runs have the tool |
| Dragging blocks | Where a dragged block lands: the nearest edge decides, a line shows it first, small blocks make a line and wide ones columns, a menu item switches a row between the two ([03-pages-and-views.md](03-pages-and-views.md)) | 2026-11-25: the placement rules by tests. In a browser, light and dark, on a page of stats, link cards, a view and a quick add: beside, above a whole line, columns beside a view, stacking in a column, a row dissolving, the handles, Move left and right, the widths switch. Drops were sent as scripted drag events | A drag by a real mouse or a hand. Dragging onto another fold's dot |
| Local ears | Voice with nothing hosted: Silero VAD and Cohere Transcribe in the page, Moonshine hearing while it starts, the pause that sends a turn, holding a reply that is talked over and steering from the mark, the Voice switch in settings, and Kokoro saying the reply a sentence at a time ([25-local-ears.md](25-local-ears.md)) | 2026-11-26, in Chrome with a microphone fed synthesised speech and real Claude: a spoken turn sent 1.4 s after the last word, a reply held 1.6 s after speech began over it, the run stopped, the cut reply kept in the thread, the next turn steered. With the voice on: first sound 1.7 s after the first words were written, the voice stopped 1.9 s after speech began over it, the mark was exactly what had been said, nothing said twice. Turn-taking, the engine, what is said and the steer, by test. Cohere Transcribe taking over from Moonshine in the built worker, fed a recording | A real voice in a real room: noise, an accent, two people. The voice heard back through a real microphone and loudspeakers: the test had no air between them. Languages other than English. The first download of the model on a slow line. Cohere Transcribe with a live microphone, and whether the note about misheard names changes what the thinker does |
| Several at once | A turn while a hatchling works stops that work, puts it down or runs beside it; runs beside in their own folder and memory; the floor, the faces of those waiting, calling a hatchling by name, typed or spoken. One turn asking for several separate things split into runs beside by the hatchling ([26-several-at-once.md](26-several-at-once.md)) | 2026-11-30: a turn split into three parts, steering a run in flight (a correction, a piece of a thought), the judge picking which work to steer, and a run beside reporting to the hatchling's own memory, by tests with a scripted agent. In Chrome on staging with real Claude: two turns as two chips, each renamed by its first card, a chip opened to its steps, its question answered from the panel, a typed answer and a correction steering the same run. Effort per turn by tests with the ACP fake. Requests kept until done (done, waiting, failed then carried on, dropped, carried across new words, a restart) by tests. 2026-11-26: stop, pause, beside, stop-all and the decision by tests with a scripted agent and judge. Name calling by tests. In a browser with a scripted agent: the waiting face, turning to it, the floor kept with the thread shut, "Back to Hatchling", "Wren, ..." typed. With real Claude and no judge: a question answered beside a build, then the build put down for a second question, picked up in its own session and landed | A real agent choosing to split a turn. A real judge choosing which work to steer. A real judge deciding. A name spoken to the local ears. `give_floor` and a helper's turns through GPT-Live |
| A goal | Keep at it: a request tried again by itself, another way each try, told every earlier try; the target button on the line; the goal rewritten or a way that comes closest picked from its chip; `alternatives`; "could not" read from a reply ([26-several-at-once.md](26-several-at-once.md)) | 2026-11-30: retries until reached, a plain request left open by "could not" and kept at with new words, alternatives picked as the new goal, three same results stopping it, the owner's stop dropping it, a goal cut off by a restart tried again while a plain request waits, a goal handed to a helper named as its work and tried again by it in the owner's conversation, by tests with a scripted agent and judge. In Chrome on a private staging copy: the target button pressed and the line reading Goal; a waiting goal's panel with its words editable, three ways to pick, Keep at it and Drop | A real agent trying another way, and choosing `alternatives` only when there is none. A real judge reading "could not" |
| Looking back | A minute after the owner's work in a conversation ends, the hatchling checks it again for anything missed, finishes it, and says only what it finished ([26-several-at-once.md](26-several-at-once.md)) | 2026-11-30: the look starting after the pause with the whole conversation, "Nothing missed." kept quiet, a finished miss said, once per owner turn, put off and stopped by new words, none after the owner's stop, by tests with a scripted agent | A real agent finding a real miss. Not seen in Chrome |
| Room to work | Panel sizes (centre, side, full) for records and full for pages, linked records as nested tables both ways, rows that unfold their links, Drawer, Dialog, Popover, Accordion, side and pill tabs, a resizable Split, full screen for any big block including embeds, field unit, places and input (segmented, radios, chips, switch, stepper, slider, long), a drop zone, the filter bar, StatusPath, LinkedTable, and folders inside folders in `FolderView` ([27-room-to-work.md](27-room-to-work.md)) | 2026-11-26, in Chrome on a private staging copy at 1440 by 900, light and dark, by script-driven clicks: a record centred, at the side beside a live page and full; a trip row unfolded to its bookings; a dialog form filled with a segmented choice, chips and a switch; a drawer opened and closed with Escape; a filter chip narrowing a table; a view made full; a page made full; a status moved from its path; nested folders browsed, a record dragged into a folder, the grid look. Checker and formatting by tests | Dragging the side edge and the split handle with a real mouse. The stepper and slider inputs, a file dropped from the desktop, the field menu's Look, a hatchling choosing the new blocks. Embed database bridge and full-screen have been added in code but not verified in a browser |
| One hatchling per job | The stork refuses a twin (same kind in the same place, or beside a module's keeper), `grow` and `merge` for the first hatchling, merge cards raised for twins already in an egg, every hatchling's job on the map ([06-hatchlings-and-stork.md](06-hatchlings-and-stork.md)) | 2026-11-27: twins refused, growing with and without a card, merging two and a declined merge, with a scripted agent | Not yet with a real egg in the app |
| Helpers may change anything here | A hatchling on this computer has the first hatchling's reach whatever its file says: all data, the whole definition, the whole map; its module is its concern ([06-hatchlings-and-stork.md](06-hatchlings-and-stork.md)) | 2026-11-30: a keeper adds a collection to its module, changes another module and writes another module's data, with a scripted agent | Not yet with a real agent in the copy in use |
| What a helper asks | Records apply at once; a removal, a money field and a structure removal ask; "Always" on a card or the owner's own words stop that ask per hatchling ([06-hatchlings-and-stork.md](06-hatchlings-and-stork.md)) | 2026-11-30: each rule, "Always", and the `asking` tool refused on a turn the owner did not give, with a scripted agent | Not yet with a real agent, nor the Always button in a browser |
| Delivered records | Records as editable pages (short fields as one list, long text as full-width sections). A collection's `present` (presentation, document, action); a record's design in its body, checked like a page; Lead, Points and Facts; decks that turn one page per flick with parts fading in; slide tones, shader visuals, icons and pictures; the `picture` tool; the local half designing what a cloud half delivers ([29-delivered-records.md](29-delivered-records.md)) | 2026-11-27 in staging (Chrome 156, 1440 by 900): a reading as a presentation, centre and full, cover and four pages, wheel and keys, the fade read back from computed styles. Tests for the checks, the data tool, the inbox design turn and pictures with a fake network. Not proven: a real hatchling designing a delivery, a real image generated, the cloud half end to end |
| Pictures | Rule 12a in every brief and a line for the drawer; `picture` finds (Wikimedia Commons, Openverse, a page's own picture or logo) or makes (styles logo, identity, story and the rest, shapes, `like` references through image edits, SVG falling back to a clear PNG); image cards with a caption or up to six frames, kept as a Grid; the drawer's `picture` with a placeholder while it waits ([31-pictures.md](31-pictures.md)) | 2026-11-30: both libraries and two page grabs live from the daemon (Kyoto photographs with credits, the Firefox SVG logo, python.org's logo, Wikipedia's lead picture). In Chrome at 800 by 600 in a fresh staging egg: `POST /api/picture` keeping found pictures, a picture card with caption and source, a four-frame card with a logo and a portrait shown whole. Tests for search, page grabs, keeping, styles, references and the SVG fallback with a fake network | A real picture made: no OpenAI key in staging. The drawer calling `picture` by voice. A hatchling choosing to show a picture on its own |
| Heartbeat | Every 15 minutes a no-tools look on the small model over the whole egg, for every hatchling; up to 3 nudges in a Heartbeat tile on home and in the toasts, each naming its hatchlings; taking one starts its first hatchling; Settings switch ([32-heartbeat.md](32-heartbeat.md)) | 2026-11-30: by tests with a scripted reader: the wait, no look when nothing changed, nudges across hatchlings, nothing raised twice, taking and putting away, quiet while talking. The tile and toast in a browser with a nudge raised by hand | A beat with real Haiku on a real egg |
| Websites | A website or other artifact is free of the page rules: real files in `sites/<page id>/`, any size, the open web, served from `sites.localhost` with the bridge, shown by one Embed; the `design-a-website` skill; a helper for a module not built yet arrives without the collections it will build ([04-ui-library.md](04-ui-library.md)) | 2026-11-30, in the in-app browser on a private staging copy: asked for a pottery studio website, the first hatchling planned it, the keeper arrived and wrote 52 KB of HTML, CSS and JS with Google Fonts and nine photos; it rendered styled, read classes from Egg, and its booking form saved a booking and updated the class's seat count. Serving, scope and bridge by tests | In the owner's Chrome. A site built with npm and a bundler. Many sites side by side sharing one origin |
| Files | Any common format made by a hatchling on Claude or Codex: the libraries Egg brings on every agent's path, `render` (HTML to PDF, PNG, MP4, WebM, GIF on a stopped clock), `file`, the `make-a-file` skill, previews of PDF, Word, sheets, slides, pictures, video, audio, Lottie, HTML, Markdown and text on pages (a page of one File is the file, full size) and on canvas cards ([33-files.md](33-files.md)) | 2026-11-30: tests for keeping, refusing paths outside the run folder, a docx made by a plain `require`, an MP4 with exact frame count and a PDF from Chrome. In Chrome on a private staging copy: every look previewed on canvas cards; a deck as a whole page, stepped to its chart slide; a motion graphic as a whole page, sought to 4 s; frame 45 of a rendered MP4 checked against its JavaScript clock and CSS animation. Real runs on the staging copy, 2026-11-30: on Claude, a helper brought by the stork loaded the skill, built a 4-slide deck with a `.cjs` script and a photo, checked frames with `render`, rendered a 6 s 1080p MP4 and put each on a page of its own; on Codex, the same helper made a two-sheet workbook with formulas and, in a run beside, a looping GIF, and put both side by side on a new page as sized File blocks | Lottie and audio previews by eye. Large files. `.make/` and `keep: false` by tests only, after the real runs |
| Publishing | Accounts by passkey on the network's own pages, linking a copy of Egg by a loopback grant, publishing a website page, an HTML file or a text file at `/s/<id>` (public or private), the public list in 16 shards with keyword search, rooms on hibernating sockets with Yjs state and cursors, a shared document editor, `egg.user`, `egg.room` and `egg.mine` on the bridge, the `publish` tool, Published (a paged, filtered list of what is online) and Everyone at home, both behind More, Share behind More on a site ([34-publishing.md](34-publishing.md)) | 2026-11-30, on a local worker (`wrangler dev`) and a private staging copy, in real Chrome with a virtual authenticator: an account made and signed in to by passkey, the daemon linked, a whiteboard and notes published and listed in Published, 23 things online shown eight to a page and filtered, found in Everyone by the start of a word, the owner drawing inside Egg and a guest seeing it with both cursors, the published text seeded once into a shared document and typed by one, read by the other, the site with no cookies, storage or reach into its frame; `scripts/try-network.ts` walks 49 checks of accounts, links, roles, files and the list | Deployed to the owner's worker on 2026-11-30, where `scripts/try-network.ts` passed all 49 checks (stand-in passkeys, linking, files in R2, the shards, rooms). Not yet: a person's own passkey on the `workers.dev` address, publishing from the copy in use, a real hatchling calling `publish`, many people in one room |
