# 05 Agent runtime

What this file decides: how a hatchling's thinking actually runs on the user's machine, what it can touch, and how small judge models are used. What hatchlings are and how they are created is in [06-hatchlings-and-stork.md](06-hatchlings-and-stork.md). Versions and sources are in [16-technology-choices.md](16-technology-choices.md).

## Egg does not own an agent loop

A hatchling's brain is a coding agent the user already has installed and signed in to. Egg starts it, gives it a job, reads its events, and controls what it can change. The agent brings the loop, the file tools and the context handling.

Benefits: the user's existing subscription pays for local work, and Egg can switch between agents.

## How agents are driven

Two interfaces, both current standards. Egg does not parse terminal output and does not keep a hand-written adapter per CLI.

| Agent | Interface | Why |
|---|---|---|
| Claude (first) | The Claude Agent SDK for TypeScript | It runs the same Claude Code the user has, and provides as code what Egg would otherwise build: a permission callback for every tool use, hooks, tools defined in Egg's own process, sessions with resume, subagents, sandbox settings, and running inside a given worktree |
| Codex, Gemini CLI, opencode and others | The Agent Client Protocol (ACP), version 1 | One client in Egg drives every agent that speaks it. Gemini CLI and opencode do natively. Codex uses the pinned `@agentclientprotocol/codex-acp` adapter |

Notes:
- Pin the Agent SDK version. It releases almost daily.
- Build against ACP version 1. Version 2 is in preview and changes the protocol.
- Start each run in its own process group, so stopping a run stops everything it started.
- ACP version 1 has an optional system prompt (`sessionCapabilities.systemPrompt`). The brief goes there when the agent offers it. Otherwise it goes first in the session's first prompt.
- ACP reports tokens as the size of the context, not a running total. Where an agent reports nothing, Egg estimates from text length so the budget, when the owner has turned it on, still stops a run.

## One event vocabulary

Events from either interface are normalised to the same set:

`text_delta`, `thinking_delta`, `tool_start`, `tool_use`, `tool_result`, `usage`, `compacted`, `status`, `error`

`tool_start` is sent the moment a model begins to write a tool call, and again as it grows: with a card's kind, title and topic ([18-canvas-sections.md](18-canvas-sections.md)), and with a page, collection or view file's place and text so far ([19-mini-window.md](19-mini-window.md)).

Each event gets a sequence number, is appended to the run's log file, and is published on the egg's event stream ([01-architecture.md](01-architecture.md)). The app renders activity from these and never from an agent's own format.

## What a run is given

- **A working folder.** Its own worktree of the definition repo ([11-git-and-history.md](11-git-and-history.md)).
- **A short brief.** Under about 4k tokens: who it is, its job, the house rules, how to use the Egg tools. The brief does not change during a session. Extra instructions for one turn travel with that turn's message.
- **Skills.** Longer how-to knowledge (how to design a dashboard, how to plan a module, how to write a migration) is packaged as Agent Skills: folders the agent loads only when the task calls for them. This is an open format the major agents support.
- **The map.** The first turn of a session starts with the egg map; later turns carry only the lines that changed, or nothing.
- **The Egg tools.** Everything else is fetched on demand through them.

There is no large "everything the app can do" preamble.

## The egg map

Few things in an egg are fixed: the graph of ids, module to collection to view, page and keeper. Everything inside them is free. The map is that graph, one line per thing, and the free part shows only as a signature (field names, block types and what they point at) plus its `why`. The daemon draws it from the definition and the record counts (`definition/map.ts`); a keeper sees only its module. A hatchling works from the map, zooms with `schema` into a module or ids it will change, and opens a file only to edit it. It costs about one line per thing, so ten modules are about 2k tokens and no tool call. A hatchling that may edit gets "to tidy" lines after the map: where an egg built before the way-around rules breaks them (a home page outside any module, a module with no overview, item pages). A keeper sees only its module's.

The map is only as good as the `why` lines. The gate's `on-the-map` rule sends back any module, collection or page a hatchling adds without a `why`, and any collection or page outside a module (a page may take its parent's). Things the user made, and things already there, are not judged.

## The Egg tools

One tool server using the Model Context Protocol, in its 2026-07-28 revision. For Claude it runs inside Egg's own process through the Agent SDK. For ACP agents the same tools are handed over when the session starts: a server on loopback HTTP under an unguessable path per run, or a small stdio bridge to it for agents that only start tool servers themselves.

The server for ACP agents is built on `@modelcontextprotocol/sdk` 1.x, which stops at revision 2025-11-25. That is what it negotiates today. The 2026-07-28 revision needs the v2 packages (`@modelcontextprotocol/server`): move to them next.

| Tool | Does |
|---|---|
| `egg.catalogue` | Returns the block catalogue, or one family of it |
| `egg.schema` | Zooms into the map: full fields, option ids, views and page outlines for a module or ids |
| `egg.query` | Reads data with a query spec |
| `egg.ops` | Changes data, within the hatchling's scope |
| `egg.check` | Validates the worktree now and returns precise errors |
| `egg.defer` | Records something deliberately left out: what, why, rough cost |
| `egg.no_block_fits` | Records a missing block: what was wanted, what was used instead |
| `egg.card` | Places a card on the stage canvas |
| `egg.ask_user` | Asks one question with two to five options |
| `egg.pin` | Pins a page to the top of the rail, or unpins one. Three between all hatchlings ([03-pages-and-views.md](03-pages-and-views.md)) |
| `egg.stork` | Requests a new hatchling |
| `egg.message` | Talks to other hatchlings and waits for their replies ([17-conversation.md](17-conversation.md)) |

For Claude the tools are bound to their run in Egg's own process and appear as `mcp__egg__catalogue`, `mcp__egg__schema` and so on: tool names cannot contain a dot. The run and hatchling ids are held by the daemon, not passed by the model.

Design notes from the current protocol:
- It is stateless. Pass the run and hatchling ids as tool arguments. Do not rely on a session.
- Long operations use the protocol's Tasks extension.
- Do not build on sampling or roots. Both are deprecated.

Definition changes are plain file edits in the worktree. Data changes are `egg.ops`. Those are the only two ways a run changes an egg.

## What a run may not do

A worktree separates work. It is not a security boundary. Three layers hold a run in:

1. **An operating-system sandbox around the agent process.** File writes are limited to the worktree and a temporary folder. The sandbox is one per process, so each run's own folder goes with each command it wraps: a run writes its own folder, never another run's, whichever run started first. Reads of private folders such as SSH keys are denied. Network access is limited to an allow list: the model provider, plus whatever the hatchling's scope names. The sandbox keeps the agent away from the macOS Keychain, so a Claude sign-in that needs refreshing cannot be saved from inside it: that run starts once more outside the sandbox, and says so in its status. For that case, and for agents without a sandbox, file reads are also confined to the worktree and the skills folder by the permission callback. ACP agents are not sandboxed yet: the allow lists are written for Claude, and a sandboxed agent must still reach the tool server on loopback. For Codex, Egg permits calls to its named MCP tools and scoped file reads and edits; shell execution stays denied.
2. **The permission callback.** Every tool use by a Claude run passes through Egg's code, which denies git commands and anything outside scope. An ACP agent's permission requests and file requests are answered by the same rules: Egg tools, reads inside the folder, edits inside the folder and never under `.git`. Everything else is denied, and nothing is allowed "always". A hatchling whose scope allows the internet may read the web from here: with `internet: true` it searches and fetches any page, and the sandbox lets any host through; with a list of hosts it fetches only from those, and does not search. A hatchling with a computer in the cloud reads the web there instead ([09-cloud-halves.md](09-cloud-halves.md)).
3. **The gate.** Whatever a run produced is validated before it reaches the live app. There is no bypass flag.

Risky results become proposals the user approves. A run never needs blanket permission, because it cannot apply anything dangerous by itself.

## Rules every building hatchling follows

These are in the base brief.

1. Build the smallest thing that serves the ask. Build in phases.
2. Call `egg.defer` for everything left for later. The growth review depends on it ([10-maturity-and-growth.md](10-maturity-and-growth.md)).
3. Use only blocks from the catalogue. If nothing fits, call `egg.no_block_fits` and use the nearest block.
4. Call `egg.check` before finishing.
5. Answer in the conversation, in one to three short sentences. A card is never the answer ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)).
6. Ask at most one question at a time, with options.

## Small jobs

Not everything needs an agent.

- **Helper calls.** A one-shot text job with no tools: summarise a record, write a commit summary, name a collection. Limited to a few at a time.
- **Direct provider calls.** Voice sessions, judges and embeddings go straight to the provider or a local model from the daemon.

## Judges

A judge is a small, fast model that answers typed questions and cannot write text. It is cheap enough to run constantly.

The default judge is OpenAI's Decisions API. It answers yes or no (as a probability), a choice, or a score, with a confidence, for about ten cents per million input tokens and up to 400 questions in one request. The owner's other judge providers plug into the same contract. A small classifier running locally in the daemon covers offline use.

```ts
judge(state, questions) -> answers
// question: { type: "yesno" | "choice" | "score", instructions, criteria? }
// answer:   yesno -> 0..1,  choice -> { choice, probabilities },  score -> { score, probabilities }
```

Confidence bands decide what happens next. The thresholds below are starting points. No provider promises calibrated confidence, so Egg keeps a small set of questions with known answers and tunes the thresholds against it.

| Band | Confidence | Action |
|---|---|---|
| Act | 0.80 and above | Use the answer |
| Confirm | 0.55 to 0.80 | Use it, and show it for confirmation |
| Escalate | Below 0.55 | Ask a larger model or the user |

Where Egg uses judges:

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

Which model does which job is configuration, not code: one setting each for the voice, the drawer, the thinker, helpers, the reader and judges. The reader is the small model that reads the talk for what it has left behind ([17-conversation.md](17-conversation.md)): unset, it is the agent's own small one (Haiku with Claude). Hatchlings can override the thinker in their own file. Settings shows the thinker on the agent row: the setting, or when it is unset, the model the agent itself chose for the latest run (from the ledger, [21-usage.md](21-usage.md)). Current defaults are in [16-technology-choices.md](16-technology-choices.md).
