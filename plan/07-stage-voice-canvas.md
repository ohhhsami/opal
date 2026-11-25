# 07 Stage: voice and canvas

What this file decides: how you converse with a hatchling. Serves E10 and E11 in [00-brief.md](00-brief.md). Pointing and hands are in [08-pointing-and-gestures.md](08-pointing-and-gestures.md). The slower agent that work is handed to is in [05-agent-runtime.md](05-agent-runtime.md).

## What the stage is

The stage has three parts, and each sits in a different place.

- **The canvas is a main surface.** It takes the place of the page, as wide as the window allows, because that is where the room is. It opens by itself when a card arrives, and from its own button (⌘J). Back returns to the page.
- **The line you talk into is always at the foot of the window.** Typed and spoken turns behave the same. The hatchling's cursor rests beside it.
- **Voice is on by default.** It starts by itself once there is an OpenAI key: at once if the microphone is already allowed, else at the first click or key press. While it is on there is no box to type into: the line is a small pill with the status ("Listening", "Muted", "Connecting"), mute, end and the thread. Typing to it ("/") opens the box. Ending it with the cross keeps it off on that device until the mic is pressed.
- **The conversation stays out of the way.** With the thread shut, what was just said shows for five seconds above the line, then fades. The whole thread opens from the line only when asked for, and by itself when something needs a yes or no. Threads, and the hatchling's cursor, are in [17-conversation.md](17-conversation.md).

On the canvas, cards flow left to right in rows and fill the width before growing down. Left alone, the canvas keeps every card in view, up to 1.3 times life size so a few cards use the space. Once you pan or zoom it yourself it stops reframing until you press Fit all. Fit all shows every card, however small that makes them.

A card's title, a note's text and each of its points are changed in place: click, type, Enter or click away to keep it, Escape to put it back. Tables on a card edit like tables on a page. Clicking inside a card counts as your hand on the canvas, so the view does not move under you.

The canvas is also a whiteboard for the owner. Tools sit in a column at its left edge, each with one letter: Move (V), Pen (P), Marker (M), Arrow (L), Eraser (E) and Note (N), the colour to draw and write notes in (the ink, or one of the five tones, which tints a note like a sticky note), and Undo line. Holding Space, or the middle button, pans with any tool. Escape goes back to Move before it closes anything. Lines are kept per conversation in the canvas's own coordinates, so they stay with the cards when the view moves, and Fit all and Clear include them. A note goes down where you click and is typed into at once; left empty, it goes. A card you drag, by its grip or its head, keeps that place on every device and after a reload. The voice is told what is drawn in a few words with the user's turn ("2 lines and 1 arrow in red"), and a note the user wrote by its words. The agents are not yet told.

With Move, cards and lines can be picked: a card by its head or grip, a line by touching it, Shift to add or take away, and dragging over empty canvas draws a box that takes in what it touches (a finger there pans instead). What is picked is ringed, moves together, takes a colour from the same swatches (lines change colour, the owner's notes their tint), is copied with ⌘D, removed with Delete, and let go with Escape. ⌘A picks everything. A corner handle scales the picked lines. Cards are never resized: their size comes from their content.

## Bubbles

- One short sentence per bubble, at most about 16 words. It is spoken and shown at the same time.
- Your speech appears as bubbles too, from the live transcript. Sounds the transcriber marks in brackets ("[breath]") are dropped, and a bubble with nothing else in it is not kept. The transcript arrives in fragments with no end-of-turn event, so the page closes a bubble at a sentence end or a pause.
- The latest bubbles show above the line. The rest are in the thread, which you can scroll.
- Anything longer than a bubble goes on the canvas as a card. The hatchling never speaks or writes a paragraph, and never reads ids, URLs, code or diagram source aloud.
- While slower work runs, its activity shows as a single quiet line that updates in place ("reading your orders"), not as a stream of bubbles.

## The voice engine: GPT-Live

The engine is OpenAI's GPT-Live, model `gpt-live-1.1`. This is the owner's choice. It is full duplex: it listens while it speaks, and it keeps the conversation going while other work happens behind it.

GPT-Live is built around delegation. The voice does not do the work. It converses, and hands work to a backend. That gives Egg three roles at three speeds:

| Role | Who | Speed | Does |
|---|---|---|---|
| Voice | GPT-Live | Immediate | Converses in short bubbles |
| Drawer | A fast model behind GPT-Live's delegation | About a second | Calls the page tools: cards, fills, navigation. Hands every need to the thinker |
| Thinker | The hatchling's agent run | Minutes | Builds, researches, changes the definition |

A need is met by building, not by advice. When the user says something they want to do, track, plan, remember or get better at, the voice says it is under way and the drawer hands it to the thinker, which plans it, asks once and builds it. Nobody has to say the word "build". Help that should keep happening becomes a new hatchling. A note card is a fact the user asked for, never a plan or a list of tips.

What is on screen is for the voice to know, not to say. A change on screen or of the pointer sends the voice nothing: the page keeps the newest state and sends it with the user's next turn. Every silent context update is also marked as not to be answered. The voice never describes the screen and never explains how to use the app unless asked.

Facts in this section come from OpenAI's docs as read on 2026-11-24. See [14-research-notes.md](14-research-notes.md), and confirm them in the Phase 0 spike.

### Connecting

There is no client token. The API key stays in the daemon.

1. The page adds the microphone track, creates a data channel named `oai-events` (before the offer), makes the offer, and waits for ICE gathering (10 s at most).
2. The page posts `{ sdp, resume? }` to the daemon at `POST /api/voice/session`.
3. The daemon calls OpenAI `POST /v1/live/sessions` with the key and `{ session, transport: { type: "webrtc", sdp } }`. It returns `{ sdp, sessionId }` to the page.
4. The page applies the answer and waits for `session.started` on the data channel. It never sends `session.start`. Audio travels on the media track.

Until `session.started`, the mic button is grey and pulses and the line reads "Connecting". On `session.started` a short rising tone plays, the button turns accent and the line reads "Listening" (E16: a label, no prose). The same after a reconnect.

To end: send `session.close`, wait for `session.closed`, then close the connection and the microphone.

When OpenAI refuses a session, the daemon turns its answer into one plain sentence and the page shows that: no credits left, a key it does not accept, a rate limit, or the first sentence of anything else. Never a status number or a block of JSON.

### Session config

Set once, when the session is created: `model`, `instructions` (the bubble rules), the voice (`audio.output.voice`, default `marin`), `delegation`, and `input` (earlier turns when resuming: at most 128 text messages and 8,192 tokens). None of these can change later. `session.update` changes only `session.delegation.responses.*`, such as the drawer's tools.

The config is built by `buildSessionConfig` in `packages/voice`, which the daemon calls.

The delegation mode cannot change during a session. Egg's default is **Responses delegation**: OpenAI runs a fast model as the drawer, with Egg's page tools as its function tools.

- The drawer is `gpt-6-luna`, with parallel tool calls on. OpenAI's guide suggests starting with them off, so the spike compares both.
- A tool call arrives as a `response.output_item.done` item (with `call_id`, `name`, `arguments`) inside a `response.event` envelope.
- The page runs the tool and returns each result with `response.item.create` (`function_call_output`, the output a string). Once every call is answered and the nested `response.completed` has arrived, it sends one `response.create`.
- A typed turn is `response.item.create` with a user message, then `response.create`.

The alternative is **client delegation**: Egg receives `session.delegation.created`, which carries no task text, supplies the context from its own transcript, and runs its own drawer through the daemon on any provider. It is more work and gives more control. Which mode ships is settled by the spike, see [13-open-decisions.md](13-open-decisions.md).

### Telling the voice things

| Need | Send |
|---|---|
| Give it context silently, such as what the user is pointing at | `session.thinking.append` |
| Have it say a result in its own words | `session.commentary.append` |
| Change its behaviour, or require exact wording | `session.instructions.append`. This can interrupt speech |

Each carries `event_id`, `delegation_id` (`null` for the session as a whole) and `content`: plain text of at most 500 tokens. Each is acknowledged by a matching `*.appended` event. A thinking or commentary append cancels the voice's pending automatic acknowledgements.

### Lifecycle

- When nobody speaks, the session drops to standby (`session.paused`), which is billed at a lower rate, and wakes on speech (`session.resumed`).
- Mute with `session.input_audio.mute` and `unmute`. The page also disables the microphone track.
- There is no client event to interrupt or cancel speech.
- The service manages its own context and summarises older turns.
- After a dropped connection, start a new session seeded with the saved text of recent turns. `session.closed` gives a reason: `close_requested`, `expired`, `content`, `remote_hangup` or `connection_lost`. Egg does not reconnect after `content`.
- The voice does not accept images. A picture of the canvas goes to the drawer or the thinker.

### Staying replaceable

The rest of the app talks to an engine contract, not to GPT-Live directly:

```ts
connect({ sessionUrl, micDeviceId, instructions, tools, onToolCall, onEvent })
  -> { setMuted, pushContext, say, instruct, sendText, close, micLevel, outLevel }
// events: status | user | assistant | listening | speaking | tool | error
```

`user` and `assistant` events are transcript fragments. `instructions` and `tools` are set by the daemon when the session is created. The page's `instructions` are appended after the start, and its `tools` list is what the page agrees to run.

Another engine can sit behind the same contract later.

## Why the canvas draws fast

Four rules. Together they are the difference between a hatchling that draws while it talks and one that makes you wait.

1. **Tools run in the page.** Placing a card is a local state change that returns at once. No round trip to the daemon.
2. **The drawer never sends coordinates.** It says what to add and optionally `next_to` a card and on which `side`. The page does the layout.
3. **Data goes by reference.** A table or chart card carries a query, not rows. The page fetches and renders.
4. **Small calls.** Many small cards arrive one by one. Nothing waits for one large payload.

Targets to measure in the spike: the first card within about 1.5 seconds of the end of speech, and a single field filled within about 1 second. If Responses delegation cannot meet them, try client delegation with Egg's own fast drawer.

Placement, done by the page, is in [18-canvas-sections.md](18-canvas-sections.md): cards sit in sections by topic, a card still being written holds its place as a placeholder, and the view follows what is drawn and what is talked about. Sizes come from measuring the content, never from the model. `move_card` still puts one card beside another, with a 56 px gap.

## The page tools

These are the drawer's function tools.

| Group | Tools |
|---|---|
| Canvas | `add_card(kind, content, next_to?, side?)`, `update_card(id, content)`, `connect(from, to, label?)`, `move_card(id, next_to, side)`, `remove_card(id)`, `arrange(template)`, `undo()` |
| App | `open(target)`, `find(text)`, `read(query)`, `fill_field(ref, value)`, `select_option(ref, value)` |
| Hand-off | `ask_thinker(task, refs?)`, `promote_card(id, target)`, `ask_user(question, options)` |

Card kinds are a small fixed set: `note`, `table`, `chart`, `diagram`, `image`, `view`, `embed`.
- `view` is a live view spec, the same format the app uses ([03-pages-and-views.md](03-pages-and-views.md)).
- `diagram` is Mermaid. The page parses it before placing it. On a syntax error the error goes back to the drawer for one silent retry.
- `chart` is a real chart block bound to a query. Charts are never drawn as diagrams.
- `embed` is the sandboxed HTML escape hatch from [04-ui-library.md](04-ui-library.md).

`ask_user` renders a choice card with two to five options. Questions are always a tool call, never markup inside spoken text.

The tools are strict function tools, defined in `packages/voice`. Content is flattened: every field is present and unused ones are null. A query is a collection plus conditions that must all hold. A `view` card takes a saved view id, or a query, fields and layout that the page turns into a view spec.

## Keeping the voice in the picture

The voice must not have to ask what is on screen. The page keeps the newest state after every change. It sends the difference from what the voice was last told as one silent context update when the user takes a turn: when they start to speak, when something changes while they are speaking, and before a typed turn. Nothing is sent between turns, because GPT-Live may answer a thinking append and has no way to forbid it ([14-research-notes.md](14-research-notes.md)). The update carries:

- current page and view
- what the user is pointing at or has focused ([08-pointing-and-gestures.md](08-pointing-and-gestures.md))
- the selection
- canvas cards as a short list: id, kind, title

Rules:
- Send short summaries with explicit corrections: "The focused field is now Due date. Before it was Status."
- Never send markup, large JSON or page content. Those stay with the drawer and the thinker.
- Keep each update under 300 tokens.
- The reason recorded for the target ("what is this?") rides on the same update, once per target.

## Handing work to the thinker

Building, research and anything that changes the app's definition goes to the hatchling's agent run.

1. The drawer calls `ask_thinker`. It returns an operation id at once.
2. The voice says one short thing and stays available. You can keep talking.
3. Progress shows as the activity line in the app, not as speech.
4. Results arrive as changes in the app and as cards on the canvas. The page then sends one sentence for the voice to say, and the detail as silent context.

Rules, which the GPT-Live docs also stress:
- Interrupting the conversation does not stop backend work. If you redirect, Egg cancels the run in the daemon and confirms the cancellation before telling you.
- A result for a cancelled or replaced operation is dropped.
- Before retrying anything, check whether it already happened.
- The hatchling says something is done only after the daemon confirms it.

## Arrangements

The hatchling presents in different ways for different purposes (E11). Each is a layout template the page owns. The drawer or thinker picks a template and supplies content. It never positions anything.

| Template | Used for | Shape |
|---|---|---|
| answer | A direct question | One card |
| plan | Proposing how to expand the app | Sitemap diagram, a card per module, sample view cards, one approve choice |
| impact | A change that touches existing data or pages | What changes, what breaks, what needs your call |
| review | Growth and health | A tab per subject, verdict and points |
| compare | Options | Columns or a two-by-two |
| timeline | History or schedule | Lanes over time |
| interview | The hatchling needs to learn something | One question card at a time |

## From canvas to app

Any card can be promoted. `promote_card` turns a view card into a page, or adds it to a dashboard. This is how a conversation becomes part of the app: what the hatchling showed you is already in the app's own format.

## Typed replies

When a turn is typed and answered by the thinker in text, the same rule holds: bubbles for the short part, cards for the rest. In text, the thinker may use only these rich forms, in this order of preference: a Markdown table, a `chart` block whose body is a table, a `mermaid` block, an `html` block (which becomes an embed). Unknown blocks fall back to plain code on a note card. Prose that fits in two bubbles is spoken as bubbles. Longer prose gives one lead bubble and the rest on a note card.
