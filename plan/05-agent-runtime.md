# 05 Agent runtime

What this file decides: how an assistant's thinking actually runs on the user's machine, what it can touch, and how small judge models are used. What assistants are and how they are created is in [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md). Versions and sources are in [16-technology-choices.md](16-technology-choices.md).

## Opal does not own an agent loop

An assistant's brain is a coding agent the user already has installed and signed in to. Opal starts it, gives it a job, reads its events and provides structured Opal tools. Those tools are scoped; the owner's local CLI choice also lets its shell commands use the computer directly.

Benefits: the user's existing subscription pays for local work, and Opal can switch between agents.

## How agents are driven

Two interfaces, both current standards. Opal does not parse terminal output and does not keep a hand-written adapter per CLI.

| Agent | Interface | Why |
|---|---|---|
| Claude (first) | The Claude Agent SDK for TypeScript | It runs the same Claude Code the user has, and provides as code what Opal would otherwise build: a permission callback for every tool use, hooks, tools defined in Opal's own process, sessions with resume, subagents, sandbox settings, and running inside a given worktree |
| Codex, Gemini CLI, opencode and others | The Agent Client Protocol (ACP), version 1 | One client in Opal drives every agent that speaks it. Gemini CLI and opencode do natively. Codex uses the `@agentclientprotocol/codex-acp` adapter, a pinned dependency of the daemon |

Notes:
- Pin the Agent SDK version. It releases almost daily.
- Build against ACP version 1. Version 2 is in preview and changes the protocol.
- Concurrent runs have separate process groups, so stopping one ends its group. After a successful Codex chat turn, Opal closes the session and its tool server and keeps one initialized adapter for up to two hours of inactivity (E10). The next chat turn in the same folder with matching access can use it. Every turn opens or resumes its own session with fresh tools. An error, cancellation, settings change or daemon shutdown retires the adapter.
- ACP version 1 has an optional system prompt (`sessionCapabilities.systemPrompt`). The brief goes there when the agent offers it. Otherwise it goes first in the session's first prompt.
- Codex, through its adapter (`runs/codex.ts`): it runs its own shell commands and makes its own edits, so ACP's file and terminal requests are not used. Opal starts it in the adapter's `agent-full-access` mode, which matches the owner's decision on CLI access; its default mode turns the network off and cannot write the worktree's git data. Its web search is `live` for an assistant with the whole web, else off. The brief is written in Claude's tool names, so a short section after it maps them: Opal's tools are the `egg` MCP server, WebSearch is its web search, WebFetch is curl, and each skill's SKILL.md is listed by path, since Codex does not load skills from another folder. Edits go through `apply_patch`, whose diffs become the same draft events as Claude's file tools. Every run asks for a reasoning effort, set again when a session is resumed, so the owner's own `~/.codex` default (often the highest) never applies: quick jobs (greeting, withdraw) the lowest it offers; each chat turn low or the most as decided below; everything else the most. Claude gets the same through the Agent SDK's `effort`. Codex runs in Opal's own folder (`CODEX_HOME`, the owner, 2026-12-08): `codex` under Opal's keys folder in use, `.staging/codex` in staging, `EGG_CODEX_HOME` to name another. So helpers' runs stay out of the Codex app, and the owner's `~/.codex` config and global AGENTS.md never apply. The cost is one more ChatGPT sign-in, made in Settings. `config.ts`, set by the daemon at start.
- Paying by use (the API card in setup, Settings `byKey`): Claude Code runs with the saved Anthropic key as `ANTHROPIC_API_KEY`, Codex with the OpenAI key as `OPENAI_API_KEY` and `CODEX_API_KEY`, and the agent is Claude when there is an Anthropic key (`runs/by-key.ts`). With a subscription chosen, no key is put in a helper's environment.
- Which copy of Claude Code and Codex a run starts: the newest Opal fetched and checked, never older than the one that ships. Their own updaters are off ([54-kept-programs.md](54-kept-programs.md)).
- Opal's runs on the Mac get `computer_` tools when the owner has turned computer use on ([55-computer-use.md](55-computer-use.md)).
- ACP reports tokens as the size of the context, not a running total. Where an agent reports nothing, Opal estimates from text length so the budget, when the owner has turned it on, still stops a run.

## One event vocabulary

Events from either interface are normalised to the same set:

`text_delta`, `thinking_delta`, `tool_start`, `tool_use`, `tool_result`, `usage`, `compacted`, `status`, `error`

`tool_start` is sent the moment a model begins to write a tool call, and again as it grows: with a card's kind, title and topic ([18-canvas-sections.md](18-canvas-sections.md)), and with a page, collection or view file's place and text so far ([19-mini-window.md](19-mini-window.md)).

Each event gets a sequence number, is appended to the run's log file, and is published on the workspace's event stream ([01-architecture.md](01-architecture.md)). The app renders activity from these and never from an agent's own format.

## What a run is given

- **A working folder.** Its own worktree of the definition repo ([11-git-and-history.md](11-git-and-history.md)).
- **A short brief.** The target is under about 4k tokens for identity, job, house rules and Opal tool instructions. Opal receives the definition format examples when building. In delegate-only mode it gets the planning and handoff instructions. Staging measurements are in [45-agent-context.md](45-agent-context.md). Extra instructions for one turn travel with that turn's message.
- **Skills.** Longer how-to knowledge (how to design a dashboard, how to plan a module, how to write a migration) is packaged as Agent Skills: folders the agent loads only when the task calls for them. This is an open format the major agents support.
- **The map.** The first turn of a session starts with the workspace map; later turns carry only the lines that changed, or nothing.
- **The Opal tools.** Everything else is fetched on demand through them.

There is no large "everything the app can do" preamble.

## The workspace map

Few things in a workspace are fixed: the graph of ids, module to collection to view, page and keeper. Everything inside them is free. The map is that graph, one line per thing, and the free part shows only as a signature (field names, block types and what they point at) plus its `why`. The daemon draws it from the definition and the record counts (`definition/map.ts`). Every assistant on this computer sees the whole map, since it may change anything. An assistant works from the map, zooms with `schema` into a module or ids it will change, and opens a file only to edit it. It costs about one line per thing, so ten modules are about 2k tokens and no tool call. An assistant that may edit gets "to tidy" lines after the map: where a workspace built before the way-around rules breaks them (a home page outside any module, a module with no overview, item pages). A keeper sees only its module's.

The map is only as good as the `why` lines. The gate's `on-the-map` rule sends back any module, collection or page an assistant adds without a `why`, and any collection or page outside a module (a page may take its parent's). Things the user made, and things already there, are not judged.

## The Opal tools

One tool server using the Model Context Protocol, in its 2026-07-28 revision. For Claude it runs inside Opal's own process through the Agent SDK. For ACP agents the same tools are handed over when the session starts: a server on loopback HTTP under an unguessable path per run, or a small stdio bridge to it for agents that only start tool servers themselves.

The server for ACP agents is built on `@modelcontextprotocol/sdk` 1.x, which stops at revision 2025-11-25. That is what it negotiates today. The 2026-07-28 revision needs the v2 packages (`@modelcontextprotocol/server`): move to them next.

| Tool | Does |
|---|---|
| `egg.catalogue` | Returns the block catalogue, or one family of it |
| `egg.schema` | Zooms into the map: full fields, option ids, views and page outlines for a module or ids |
| `egg.query` | Reads data with a query spec |
| `egg.read_result` | Reads a large query or conversation lookup by handle, page or literal match. The complete snapshot is available on request ([45-agent-context.md](45-agent-context.md)) |
| `egg.ops` | Changes data, within the assistant's scope |
| `egg.check` | Validates the worktree now and returns precise errors |
| `egg.defer` | Records something deliberately left out: what, why, rough cost |
| `egg.no_block_fits` | Records a missing block: what was wanted, what was used instead |
| `egg.card` | Places a card on the stage canvas |
| `egg.file` | Keeps a file the assistant made, in any format, and previews it ([33-files.md](33-files.md)) |
| `egg.render` | Turns an HTML file into a PDF, a picture or a video, frame by frame ([33-files.md](33-files.md)) |
| `egg.ask_user` | Asks a question with options, as often as needed, but only about what is personal to the owner. Below |
| `egg.pin` | Pins a page to the top of the rail, or unpins one. Three between all assistants ([03-pages-and-views.md](03-pages-and-views.md)) |
| `egg.bus` | Requests a new assistant |
| `egg.message` | Talks to other assistants and waits for their replies ([17-conversation.md](17-conversation.md)) |
| `egg.other_work` | Reads the work in flight beside it, the work finished here, what is not done, and other conversations ([26-several-at-once.md](26-several-at-once.md)) |
| `egg.alternatives` | Only on a goal: there is no way to reach it, so the ways that come closest go to the owner to pick ([26-several-at-once.md](26-several-at-once.md)) |
| `egg.beside` | Hands one part of a turn that asks for several separate things to a run of its own, so the parts go on at once ([26-several-at-once.md](26-several-at-once.md)) |
| `egg.app` | Opal only. Anything the owner can do in Opal, through the API the app's own buttons call (answering or clearing a waiting card, settings, threads, removing an assistant). `look` lists the routes with the code that answers each, so what a route takes is read from the code. Reading works in any run; changing only in a turn the owner gave. Not the event stream or a voice session (the owner, 2026-12-03) |

For Claude the tools are bound to their run in Opal's own process and appear as `mcp__egg__catalogue`, `mcp__egg__schema` and so on: tool names cannot contain a dot. The run and assistant ids are held by the daemon, not passed by the model.

Design notes from the current protocol:
- It is stateless. Pass the run and assistant ids as tool arguments. Do not rely on a session.
- Long operations use the protocol's Tasks extension.
- Do not build on sampling or roots. Both are deprecated.

Normal definition changes are plain file edits in the worktree; normal data changes use `egg.ops`. Direct CLI commands can also change local files, services and data without Opal's gate.

## How hard a turn is thought about

Deep thinking made replies slow: measured on 2026-11-30 in the workspace in use, Codex on the owner's default spent 8 to 26 seconds thinking before each step and over two minutes before one card. So each chat turn is given a tier (`runs/effort.ts`), from one judge question that also says whether the turn is talk and so no request ([26-several-at-once.md](26-several-at-once.md)): low for talk or a clear instruction (one change, an answer, one look-up); medium for some thinking (a few changes, a small page, a short comparison); high for real thinking (building or redesigning, approving a plan to build, research, a plan, several steps); max for a whole complex application, website or game. Low and medium are the agent's low and medium effort; high and max get the most it offers, no cap (the owner, 2026-11-30). Set every turn, since Codex keeps a session's level. The judge weighs the turn while Opal routes it and prepares the working folder. When the agent is ready, Opal uses a decision already at least 0.6 sure. Otherwise a word of building is high, fourteen words or fewer low, the rest medium. Work handed to a helper with no turn behind it (Opal handing on, a routine) is weighed the same way before it starts.

## A run that fails

The assistant says why when the owner can act on it: a model's usage limit reached (naming the model, with when it resets), a model or agent the plan does not include, or the agent signed out. Anything else is "Something went wrong on my side." (`runs/failed.ts`).

In the Runs tab, open a failed, stopped or over-budget run to see its recorded error or run note and the last confirmed save (E1, E16). The save comes from the timeline receipt for a committed data batch or landed definition linked to that run. The receipt shows when it was saved and whether it was undone. Older runs may have only a short note, and work outside Opal's history has no receipt. Recovery is manual.

## No caps on what an agent may do

The owner removed every cap that made assistants less able, on 2026-11-30: a run beside is given the whole conversation, not the last few messages, and nothing it is told is cut short; every topic keeps its memory; runs beside have no count; a Claude run has no step limit; assistants may hand a conversation on as far as it needs; a rejected change is fixed until it passes (only the same errors four times running stop it); an assistant asks and offers as often as it needs and keeps notes of any length; and **every assistant may search and read the whole web** from this Mac, whatever its file's internet scope, which still decides what its cloud half reaches. Kept on purpose: a new module is planned and waits for the owner's yes before it is built.

**Find out, ask only what is personal** (the owner, 2026-12-03). An assistant looks up whatever can be found (prices, addresses, hours, schedules, how something works) in the workspace, `other_work` and the web, fills the fields with it and cites where it came from. It never asks the owner to look something up or leaves a field for them to fill. `ask_user` is for what only the owner knows or decides: their own facts, taste and plans, a choice between real options, a yes to spend or remove. Unsure with nothing personal to ask, it takes the likeliest answer and says what it assumed. Opal puts outside facts in the build task instead of asking for them. Every brief says this (rule 9), and every brief working on this Mac lists WebSearch and WebFetch, whatever the file's internet scope.

## Local CLI access

A worktree separates normal Opal changes. The owner chose to let local CLI tools run with the user's normal computer permissions.

- Claude's Bash tool, ACP terminal commands and Codex's own shell can read and change files across the computer, use installed programs, access the network and run git. They are not OS-sandboxed.
- Local structured file readers can open kept files from earlier turns in this workspace. Structured edits stay in the worktree and go through the gate (E1, E9). Opal's data tools use the ops endpoint. Web tools on this Mac reach the whole web; the declared internet scope applies to the cloud half.
- CLI commands can bypass the gate, direct data validation, automatic history and proposals. This is a deliberate tradeoff against E1 and E7, recorded on 2026-11-27. Prefer Opal's tools for changes that should be validated and shown in the mini window.

## Rules every building assistant follows

These are in the base brief.

1. Build the smallest thing that serves the ask. Build in phases.
2. Call `egg.defer` for everything left for later. The growth review depends on it ([10-maturity-and-growth.md](10-maturity-and-growth.md)).
3. Use only blocks from the catalogue. If nothing fits, call `egg.no_block_fits` and use the nearest block.
4. Call `egg.check` before finishing.
5. Answer in the conversation, in one to three short sentences. A card is never the answer ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)).
6. Ask what it needs to know, with options.

## Small jobs

Not everything needs an agent.

- **Helper calls.** A one-shot text job with no tools: summarise a record, write a commit summary, name a collection. Limited to a few at a time.
- **Direct provider calls.** Voice sessions, judges and embeddings go straight to the provider or a local model from the daemon.

## Judges

A judge is a small, fast model that answers typed questions and cannot write text. It is cheap enough to run constantly.

The default judge is OpenAI's Decisions API. It answers yes or no (as a probability), a choice, or a score, with a confidence, for about ten cents per million input tokens and up to 400 questions in one request. Settings → Helpers → Model keys → Decision API also offers Cloudflare Clef (account ID and Workers AI token) and TypeSafe Jev (API key). The daemon uses the selected provider for every judge call. Credentials stay on the Mac, and switching back reuses the saved key (E2, E16). Without a working provider, callers use their own rules. Local Clef is planned.

```ts
judge(state, questions) -> answers
// question: { type: "yesno" | "choice" | "score", instructions, criteria? }
// answer:   yesno -> 0..1,  choice -> { choice, probabilities },  score -> { score, probabilities }
```

Confidence bands decide what happens next. The thresholds below are starting points. No provider promises calibrated confidence, so Opal keeps a small set of questions with known answers and tunes the thresholds against it.

| Band | Confidence | Action |
|---|---|---|
| Act | 0.80 and above | Use the answer |
| Confirm | 0.55 to 0.80 | Use it, and show it for confirmation |
| Escalate | Below 0.55 | Ask a larger model or the user |

Where Opal uses judges:

- Routing a user's turn: answer, fill something in, build, or research.
- Classifying the risk of a proposed change.
- The growth checklist.
- The "does this text over-explain" flag in [04-ui-library.md](04-ui-library.md).
- House-rule flags at the gate.
- Matching duplicates during clean-up.
- Deciding what a turn does to the work in flight: stop it, put it down, or run beside it ([26-several-at-once.md](26-several-at-once.md)).

Rules for using them:

- **A judge flags or routes. It never blocks and never removes a finding.** If the judge is off or fails, the caller carries on without it.
- One clause per question. Judges read literally.
- No counting, no arithmetic, no dates. Compute those in code.
- No colour judgments.
- Send only the small piece of state the question is about.

## Model choice

Which model does which job is configuration, not code: one setting each for the voice, the drawer, Opal (`thinker`), helpers, the reader and judges. Opal always names the model it asks the agent for: Claude runs with no setting sources, so the owner's own Claude Code default never applies, and the account's default was Fable (found 2026-12-04, when Fable's limit stopped every assistant).

The ladder (the owner, 2026-12-04; `@egg/schema` `model-tiers.ts`): low Haiku, medium Sonnet, high Opus, max Fable; with Codex Luna, Terra, Sol, Astra. A setting is a tier, so it keeps its meaning when the brain changes, or a model id. Settings has a row for each (Opal, Helpers), and an assistant's window sets its own (in its file), which wins.

- **Opal** keeps one model: Opus unless set. Its effort still follows the turn.
- **A helper** follows the work by default: the tier of the turn or the handed work picks its model. A fixed setting or its own wins.
- **Max is asked every time**: "Fable 5.2 for this?" with Fable or Opus. Unanswered in 5 minutes, Opus.
- **A memory remembers its model.** When the next turn needs another, the memory is summarised on the model it was made on (no tools, low effort) and a new session starts on the next with the summary and the whole map (`runs/model-pick.ts`). A summary that fails gives the conversation so far instead. The first move of a memory is free; a later move up asks "Move to Opus 5.5? Memory gets summarised." Work never moves down by itself, since a summary costs more than staying.
- **The owner changing an assistant's model mid-work** moves the work there at once, by the same summary, without asking.
- **A model runs on its own vendor's brain, always.** When the brain in Settings changes (or a limit lifts), a memory made on the other one comes to the new brain's model at the next turn, unasked, by the same summary. Claude is never asked for one of Codex's models, nor Codex for Claude's (found 2026-12-06: after a switch to Claude, every scheduled run still asked it for Sol and failed).
- **Small jobs name their model too** (`runs/small.ts`): the heartbeat, greeting, reader, board lines, search, nightly read and world lines on the low tier, the growth look, polish and post draft on Opal's. They follow limits and stand-ins as a run does, and learn a limit they meet.

### Limits

Every run checks model limits before it picks (the owner, 2026-12-04; `runs/limits.ts`). A limit is learned when met: Claude's stream says a window is used up (`rate_limit_event`, with when it resets and whether it is the whole plan or one line such as Opus), and Claude's and Codex's errors say so in words. Codex can say it as its reply beside an empty error ("try again at Dec 12th, 2026 12:31 PM"): the reply is read too. Each is kept until it resets, for a vendor or a line; with no reset time, for an hour.

- A model held by a limit is not picked: the nearest free one is, the same vendor a tier down, then up (never to max unless max was wanted).
- **On a limit: Any brain** (Settings, on by default) lets the work go to another vendor at the same tier when its own has nothing free: Claude to Codex and back. Off, it stays with its vendor, and a run with nothing free says which model's limit and until when.
- A run that meets a limit mid-work goes on at once with the stand-in, from the conversation so far (a held model cannot summarise), its folder as it left it. One notice says so.
- Settings lists the limits that hold. A new vendor is a ladder, a row in `VENDORS` and its agent's driver.
- **Signed out, or not on the plan** (the owner, 2026-12-07). Held like a limit, with a reason: an agent signed out holds its vendor for 5 minutes; a model the plan lacks holds its line, and an agent the plan lacks its vendor, for 3 hours. The work moves the same way, and the notice says "signed out" or "not available". A driver is not available while its own program says it is signed out (`claude auth status`, `codex login status`); no answer is not signed out.

The reader is the small model that reads the talk for what it has left behind ([17-conversation.md](17-conversation.md)): unset, it is the low tier of the brain in Settings (Haiku, Luna). The same model looks deeper for search when asked ([02-data-model.md](02-data-model.md)). A run that fails on a model's limit names the model, and one whose agent has no such model says "I cannot use Sol 6.2 here. Pick another in Settings." Current defaults are in [16-technology-choices.md](16-technology-choices.md).
