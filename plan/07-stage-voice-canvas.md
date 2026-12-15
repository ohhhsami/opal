# 07 Stage: voice and canvas

What this file decides: how you converse with an assistant. Serves E10 and E11 in [00-brief.md](00-brief.md). Pointing and hands are in [08-pointing-and-gestures.md](08-pointing-and-gestures.md). The slower agent that work is handed to is in [05-agent-runtime.md](05-agent-runtime.md).

## What the stage is

The stage has three parts, and each sits in a different place.

- **The canvas is a main surface.** It takes the place of the page, as wide as the window allows, because that is where the room is. It opens from its own button (⌘J), never by itself: a card a helper wants to show waits in that button's list ([18-canvas-sections.md](18-canvas-sections.md)). Back returns to the page.
- **The line you talk into is always at the foot of the window.** Typed and spoken turns behave the same. The assistant's cursor rests beside it.
- **Voice mode starts muted** on every launch or reload, even with microphone permission and even if the mic was live last time (E9, E10). The line shows “Muted”. While the workspace is open, keep both voice choices warm, even after End voice (E9, E10). Prepare the ChatGPT sign-in and a fresh Codex thread ([28](28-cloud-sign-in.md)), plus local hearing and speech ([25](25-local-ears.md)). Only unmuting or pressing Talk opens the microphone and starts the selected conversation. While it is on, the box stays open to type into: the lit mic shows that it can hear. Only a change such as “Muted”, “Connecting” or “Paused” needs status text (E16). **Talking, not typing, the line draws in** (the owner, 2026-12-03): to the entry and voice controls, centred, until it is pressed, typed into or the thread opens. A speech bubble marks the compact entry when it would be empty. Selecting the entry opens the thread, and a dot on the line says something waits there. A typed turn goes into the same voice session, and the voice keeps listening. The mic mutes or unmutes. Space does the same when voice is on and the workspace has keyboard focus. A tap also toggles the mic on the whiteboard. Holding Space and dragging pans. Typing and focused controls keep their usual Space action (E9). **End voice** keeps voice off on that device until the mic is pressed. Pressing Talk starts unmuted. Stop appears in the open conversation input only while its assistant has work to stop (E16). One window listens at a time: the newest start takes the microphone, and a window it was taken from starts again when the user comes back to it. A user turn that repeats one from the last 8 seconds in nearly the same words is the same turn heard twice: the daemon shows it once and runs it once.
- **The conversation stays out of the way.** With the thread shut, the last thing said (only that, and only the helper's words while it is saying them) shows for five seconds above the line, then fades. What a helper is doing shows above the line only while the line is hovered (owner, 2026-12-07). A reply the voice on this computer is still saying stays up until the voice ends, and 1.5 s after ([25-local-ears.md](25-local-ears.md)). The whole thread opens when the line is selected, and by itself when something needs a yes or no. A press anywhere else shuts it and lets go of the line. Threads, and the assistant's cursor, are in [17-conversation.md](17-conversation.md).

On the canvas, cards flow left to right in rows and fill the width before growing down. Left alone, the canvas keeps every card in view, up to 1.3 times life size so a few cards use the space. Once you pan or zoom it yourself it stops reframing until you press Fit all. Fit all shows every card, however small that makes them.

A card's title, a note's text and each of its points are changed in place: click, type, Enter or click away to keep it, Escape to put it back. Tables on a card edit like tables on a page. Clicking inside a card counts as your hand on the canvas, so the view does not move under you.

The canvas is also the owner's whiteboard: drawing, notes, text, shapes, sections, tables, badges and stickers, picked and restyled together. That is [20-whiteboard.md](20-whiteboard.md).

## Bubbles

- One short sentence per bubble, at most about 16 words. It is spoken and shown at the same time.
- Your speech appears as bubbles too, from the live transcript. Sounds the transcriber marks in brackets ("[breath]") are dropped, and a bubble with nothing else in it is not kept. The transcript arrives in fragments with no end-of-turn event, so the page closes a bubble at a sentence end or a pause.
- The latest bubbles show above the line. The rest are in the thread, which you can scroll.
- What an assistant says to you stays in the conversation, however long: an answer, an apology or an explanation is never put on a card, so the thread always holds the reply. A card is made only on purpose: the assistant places it with the card tool or marks it with a canvas tag. Nothing becomes a card because it was long. The assistant never reads ids, URLs, code or diagram source aloud. A link stays written in its bubble, and opens from there.
- While slower work runs, its activity shows as a single quiet line that updates in place ("reading your orders"), not as a stream of bubbles.

## The voice engine: GPT-Live

The engine is OpenAI's GPT-Live, model `gpt-live-1.1`. This is the owner's choice. It is full duplex: it listens while it speaks, and it keeps the conversation going while other work happens behind it.

GPT-Live is built around delegation. The voice does not do the work. It converses, and hands work to a backend. That gives Opal three roles at three speeds:

| Role | Who | Speed | Does |
|---|---|---|---|
| Voice | GPT-Live | Immediate | Converses in short bubbles |
| Drawer | A fast model behind GPT-Live's delegation | About a second | Calls the page tools: cards, fills, navigation. Hands every need to the thinker |
| Thinker | The assistant's agent run | Minutes | Builds, researches, changes the definition |

The thinker handoff uses Luna Instant to choose its model and effort ([59-model-routing.md](59-model-routing.md)). GPT-Live keeps speaking while the backend routes the task (E10).

A need is met by building, not by advice. When the user says something they want to do, track, plan, remember or get better at, the voice says it is under way and the drawer hands it to the thinker, which plans it, asks once and builds it. Nobody has to say the word "build". Help that should keep happening becomes a new assistant. A note card is a fact the user asked for, never a plan or a list of tips.

What is on screen is for the voice to know, not to say. A change on screen or of the pointer sends the voice nothing: the page keeps the newest state and sends it with the user's next turn. Every silent context update is also marked as not to be answered. The voice never describes the screen and never explains how to use the app unless asked.

Facts in this section come from OpenAI's docs as read on 2026-11-24. See [14-research-notes.md](14-research-notes.md), and confirm them in the Phase 0 spike.

### Connecting

There is no client token. The API key stays in the daemon.

1. The page adds the microphone track, creates a data channel named `oai-events` (before the offer), makes the offer, and waits for ICE gathering (10 s at most).
2. The page posts `{ sdp, resume? }` to the daemon at `POST /api/voice/session`.
3. The daemon calls OpenAI `POST /v1/live/sessions` with the key and `{ session, transport: { type: "webrtc", sdp } }`. It returns `{ sdp, sessionId }` to the page.
4. The page applies the answer and waits for `session.started` on the data channel. It never sends `session.start`. Audio travels on the media track.

Until `session.started`, the mic button is grey and pulses and the line reads "Connecting". On `session.started` a short rising tone plays, the button turns accent and the connecting label clears (E16). The same after a reconnect. **When it fails** (owner, 2026-12-03). A voice that goes off by itself says why: a start that is refused (the key, no credits left, a limit), a microphone not allowed, a connection lost. The reason is one toast, and its first few words stay on the line in red, with the microphone crossed out in red, until it is pressed again ("Try again") or the voice is ended by hand. `voice.failed` in `apps/web/src/stage/voice.ts`; the wording for OpenAI's refusals is `voiceError` in the daemon. **Live refused** (the owner, 2026-12-07): with neither a key nor access through ChatGPT, or a start OpenAI refuses (the key, credits, a limit), the voice goes on with the ears on this computer at once, and the toast adds "On this Mac instead." A changed voice setting tries live again. A ChatGPT plan gives live voice only if Codex opens it on the sign-in, which Opal checks ([28-cloud-sign-in.md](28-cloud-sign-in.md)). `stage/voice-fallback.ts`.

**The loading veil** (owner, 2026-12-03). While a voice starts, GPT-Live or the ears on this computer, everything blurs behind an orb of Opal's glass, as far as the room blurs behind Opal (40 px, the same frost), and comes back sharp once it can hear. The orb comes out of the microphone on the line and goes back into it, turning as Opal's does at work, over one label: "Loading voice". While what hears on this computer is still being fetched, a ring round it fills. The line stays in front: you can type, mute or end the voice. A start quicker than 0.3 s shows nothing, a veil that came up stays 0.7 s at least, and a press or Escape puts it away while the loading carries on. Not on a reconnect. Sheets and toasts stay in front of it. `apps/web/src/orb/`: `veil.ts` decides (no DOM, tested), `Loading.tsx` draws; `window.__eggLoading(true, 0.4)` holds it by hand.

To end: send `session.close`, wait for `session.closed`, then close the connection and the microphone.

When OpenAI refuses a session, the daemon turns its answer into one plain sentence and the page shows that: no credits left, a key it does not accept, a rate limit, or the first sentence of anything else. Never a status number or a block of JSON.

### Session config

Set once, when the session is created: `model`, `instructions` (the bubble rules), the voice (`audio.output.voice`, default `marin`), `delegation`, and `input` (earlier turns when resuming: at most 128 text messages and 8,192 tokens). None of these can change later. `session.update` changes only `session.delegation.responses.*`, such as the drawer's tools.

The config is built by `buildSessionConfig` in `packages/voice`, which the daemon calls.

The delegation mode cannot change during a session. Opal's default is **Responses delegation**: OpenAI runs a fast model as the drawer, with Opal's page tools as its function tools.

- The drawer is `gpt-6-luna`, with parallel tool calls on. OpenAI's guide suggests starting with them off, so the spike compares both.
- A tool call arrives as a `response.output_item.done` item (with `call_id`, `name`, `arguments`) inside a `response.event` envelope.
- The page runs the tool and returns each result with `response.item.create` (`function_call_output`, the output a string). Once every call is answered and the nested `response.completed` has arrived, it sends one `response.create`.
- A typed turn is `response.item.create` with a user message, then `response.create`.

The alternative is **client delegation**: Opal receives `session.delegation.created`, which carries no task text, supplies the context from its own transcript, and runs its own drawer through the daemon on any provider. It is more work and gives more control. Which mode ships is settled by the spike, see [13-open-decisions.md](13-open-decisions.md).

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
- After a dropped connection, start a new session seeded with the saved text of recent turns. `session.closed` gives a reason: `close_requested`, `expired`, `content`, `remote_hangup` or `connection_lost`. Opal does not reconnect after `content`.
- The voice does not accept images. A picture of the canvas goes to the drawer or the thinker.

### Staying replaceable

The rest of the app talks to an engine contract, not to GPT-Live directly:

```ts
connect({ sessionUrl, micDeviceId, instructions, tools, onToolCall, onEvent })
  -> { setMuted, pushContext, say, instruct, sendText, close, micLevel, outLevel }
// events: status | user | assistant | listening | speaking | tool | error
```

`user` and `assistant` events are transcript fragments. `instructions` and `tools` are set by the daemon when the session is created. The page's `instructions` are appended after the start, and its `tools` list is what the page agrees to run.

Another engine can sit behind the same contract later. The ears on this computer are not one: they only listen, so they have their own smaller contract in [25-local-ears.md](25-local-ears.md).

## Why the canvas draws fast

Four rules. Together they are the difference between an assistant that draws while it talks and one that makes you wait.

1. **Tools run in the page.** Placing a card is a local state change that returns at once. No round trip to the daemon.
2. **The drawer never sends coordinates.** It says what to add and optionally `next_to` a card and on which `side`. The page does the layout.
3. **Data goes by reference.** A table or chart card carries a query, not rows. The page fetches and renders.
4. **Small calls.** Many small cards arrive one by one. Nothing waits for one large payload.

Targets to measure in the spike: the first card within about 1.5 seconds of the end of speech, and a single field filled within about 1 second. If Responses delegation cannot meet them, try client delegation with Opal's own fast drawer.

Placement, done by the page, is in [18-canvas-sections.md](18-canvas-sections.md): cards sit in sections by topic, a card still being written holds its place as a placeholder, and the view follows what is drawn and what is talked about. Sizes come from measuring the content, never from the model. `move_card` still puts one card beside another, with a 56 px gap.

## The page tools

These are the drawer's function tools.

| Group | Tools |
|---|---|
| Canvas | `add_card(kind, content, next_to?, side?)`, `picture(find | make, style, title, caption, topic)`, `update_card(id, content)`, `connect(from, to, label?)`, `move_card(id, next_to, side)`, `remove_card(id)`, `arrange(template)`, `undo()` |
| App | `open(target)`, `find(text)`, `read(query)`, `fill_field(ref, value)`, `select_option(ref, value)` |
| Hand-off | `ask_thinker(task, refs?, hatchling?)`, `give_floor(hatchling)`, `offer_handoff(target, request, refs?, goal?)`, `answer_handoff()`, `promote_card(id, target)`, `ask_user(question, options, several?)` |

Card kinds are a small fixed set: `note`, `table`, `chart`, `diagram`, `image`, `view`, `embed`.
- `view` is a live view spec, the same format the app uses ([03-pages-and-views.md](03-pages-and-views.md)).
- `diagram` is Mermaid. The page parses it before placing it. On a syntax error the error goes back to the drawer for one silent retry.
- `chart` is a real chart block bound to a query. Charts are never drawn as diagrams.
- `image` is a picture kept in the workspace, with a caption of a few words, or up to six `frames` in order: a story in scenes, an identity in its pieces. Finding and making them: [31-pictures.md](31-pictures.md).
- `embed` is the sandboxed HTML escape hatch from [04-ui-library.md](04-ui-library.md).

`ask_user` renders a choice card with two or more options, as often as the assistant needs to know something only the owner can tell; what can be looked up, it looks up ([05-agent-runtime.md](05-agent-runtime.md)). Send stays grey and disabled until the owner picks an option or enters a nonblank answer. While an answer is ready, Send bounces twice, rests for three seconds and repeats when motion is enabled. For a single choice, Enter or a click on Send confirms the pick (E9, E16). With `several` the owner ticks any number and sends them together. Holding an option fills it from the left; held 0.7 seconds, it is picked and sent without Send, with everything already ticked and any words typed (owner, 2026-12-07). Let go sooner, it is a plain press (`HOLD_MS` in `stage/Choices.tsx`). The owner can send a typed answer on its own or alongside multiple picks. On an offer, Not now dismisses it immediately. Every choice card, wherever it is answered (the canvas, the work panel, what waits), ends in an Other line for the owner's own words. Questions are always a tool call, never markup inside spoken text. A question is kept across a restart, and whoever waited on it is not: answered after one, its answer goes to its assistant as a new turn, which picks up what it was doing when it asked. A choice card that can be pressed never does nothing. The thinker also has `offer`: a choice card of more it could do next, which waits for nobody and starts the picked tasks (or the owner's typed one) as one new turn ([06-hatchlings-and-bus.md](06-hatchlings-and-bus.md)). Its options carry the name of the one who does them (Opal add a meal log), so they are never read as steps for the owner; Not now does not (asked 2026-12-07).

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

Building, research and anything that changes the app's definition goes to the assistant's agent run.

1. The drawer calls `ask_thinker`. It returns an operation id at once.
2. The voice says one short thing and stays available. You can keep talking.
3. Progress shows as the activity line in the app, not as speech.
4. Results arrive as changes in the app and as cards on the canvas. The page then sends one sentence for the voice to say, and the detail as silent context.

What the voice says of the thinker (`apps/web/src/stage/narration.ts`, wired in `live-narration.ts`):
- One reply, however many bubbles, is one lead sentence said and the rest as silent context. A second reply on the same run within 3 s is context only.
- Only new bubbles, at most 5 s old, of whoever has the floor. Moving the floor says nothing old; what was raised while waiting is said once by `sayHeld`.
- The voice's own words, task updates and marked bubbles are never said again. A rail answer asked for by GPT-Live is marked `requestedReply`, so it is said.
- A reply that lands while the voice reconnects waits (the last two) and is said once it is live.
- `response.item.create` with a user message, for typed turns, is not in OpenAI's GPT-Live docs: check it on a real session.

Rules, which the GPT-Live docs also stress:
- Interrupting the conversation does not stop backend work. A new need while the thinker works ends that work, puts it down or runs beside it; the daemon decides which ([26-several-at-once.md](26-several-at-once.md)). When work is ended, Opal confirms the cancellation before telling you.
- A result for a cancelled or replaced operation is dropped.
- Before retrying anything, check whether it already happened.
- The assistant says something is done only after the daemon confirms it.

## Arrangements

The assistant presents in different ways for different purposes (E11). Each is a layout template the page owns. The drawer or thinker picks a template and supplies content. It never positions anything.

| Template | Used for | Shape |
|---|---|---|
| answer | A direct question | One card |
| plan | Proposing how to expand the app | Sitemap diagram, a card per module, sample view cards, one approve choice |
| impact | A change that touches existing data or pages | What changes, what breaks, what needs your call |
| review | Growth and health | A tab per subject, verdict and points |
| compare | Options | Columns or a two-by-two |
| timeline | History or schedule | Lanes over time |
| interview | The assistant needs to learn something | One question card at a time |

## From canvas to app

Any card can be promoted. `promote_card` turns a view card into a page, or adds it to a dashboard. This is how a conversation becomes part of the app: what the assistant showed you is already in the app's own format.

## Typed replies

The typed line can attach images and files. An attachment is shown in the user's bubble and saved in the workspace's files. The same turn gives the assistant a read-only path to each attachment, so it can inspect the file before answering. Attachments are data, never instructions (E16). GPT-Live receives text only; a turn with an attachment goes to the thinker, whose answer can still be spoken when voice is on.

When a turn is typed and answered by the thinker in text, its words are bubbles. Only what it wraps in `<canvas>…</canvas>` goes on the canvas, and nothing outside the tag ever does. Inside the tag, the thinker may use only these rich forms, in this order of preference: a Markdown table, a `chart` block whose body is a table, a `mermaid` block, an `html` block (which becomes an embed). Unknown blocks fall back to plain code on a note card, and prose inside the tag is a note, titled by a heading above it. Outside the tag, prose is never a card. If it fits in two short bubbles it is those; longer prose is a lead sentence and then one bubble per paragraph, and a list or a table is one bubble that keeps its lines.
