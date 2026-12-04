# 25 Local ears

What this file decides: the other way to talk to an assistant by voice, with nothing hosted. A voice detector, a transcriber and a voice run on this computer. Serves E10 and E15 in [00-brief.md](00-brief.md). The hosted voice is in [07-stage-voice-canvas.md](07-stage-voice-canvas.md).

## What it is

Settings has one switch, Voice: GPT-Live or This Mac. This Mac needs no key and costs nothing to listen.

| | GPT-Live | This Mac |
|---|---|---|
| Hears | OpenAI | Silero VAD and Cohere Transcribe, in the page |
| Answers | The voice, then the drawer, then the thinker | The thinker, directly |
| Speaks | Yes | Yes, with Kokoro, or text only: the Speaks switch under Voice |
| Key | OpenAI | None |

Everything else is the same: the pill at the foot of the window, mute, end, the chime when it starts to listen, your words shown as you say them, typing with "/".

Until it can hear, the loading veil is up ([07-stage-voice-canvas.md](07-stage-voice-canvas.md), Connecting). Its ring shows how much of the small words model has been fetched, the first time. The large model and the voice load behind it and are not waited for.

## A turn

1. The detector hears speech start and end. A stretch ends after 0.6 s of quiet.
2. Each finished stretch is transcribed. While you are still speaking, what you have said so far is transcribed every 0.6 s and shown as your draft.
3. When 0.7 s more passes with no new speech and every transcript is in, the stretches are joined and sent as one turn to the thinker. That is about 1.3 s after you stop. Speaking again inside that time carries the turn on.
4. The turn goes where a typed turn goes: `POST /api/chat`. It carries one note for the thinker: the words were transcribed, names and terms may be misheard, match them against the workspace and the thread, and ask only when a wrong guess would matter. With Speaks on, it also says to begin the reply with one short, simple sentence of what was understood ("You want me to build it."), so a mishearing is heard before the work. Not for a greeting, thanks, or a yes or no.

Sounds are not turns. A transcript that is only a bracketed sound, a filler, or the phrases a transcriber writes for silence is dropped.

## Talking over a reply

A reply is in flight while the run of the assistant with the floor is running or checking, and while it is still being said. A run waiting on a question is not a reply: an answer to it is an ordinary turn.

1. You start to speak while a reply is being written. Nothing changes yet.
2. Once three different words are heard, the reply is **held**: what is shown of it stops where it was and dims, and the voice stops mid-word. The run goes on writing underneath.
3. If it was a noise or a word or two, the hold lets go: the reply shows again, caught up, and the voice carries on from where it stopped.
4. When you finish, your words are sent with the **mark**: the reply as far as it had been said when the hold began, up to and with the piece being spoken. With Speaks off, as far as it had been written.
5. The daemon stops the run in flight, keeps the reply up to the mark in the thread ending in "…", adds your words, and starts a new turn in the same session. That turn is told how far the reply had got and to go on from what you said.

Step 5 is the turn that steers. Words that are plainly something else, or that ask to go first, leave the run alone or put it down instead ([26-several-at-once.md](26-several-at-once.md)). The assistant heard and said is the one with the floor, and a turn that calls another by name gives it the floor.

Fewer than three words over a reply never interrupt it. To stop a reply with one word, use the stop button.

If the reply ends while you are still speaking, your words are an ordinary turn that still carries the mark.

## Speaking

- The moment a spoken turn is sent, the assistant says a short "Okay", "Sure", "Right", "Got it" or "Alright", never the same twice in a row. Real words only: the voice spells out sounds such as "Mm-hm", so the wait for the reply is not silent. They are made when the voice loads. It is not part of the reply or the mark, and the reply plays after it.
- The reply is said as it is written, a sentence at a time. A sentence of more than about 20 words is said in pieces, split at a comma where there is one, so the first sound comes soon and a hold lands close to where you came in.
- A last sentence is said once nothing more has been written for 0.7 s, so "Building it now." is not kept back while a tool runs.
- Only words are said: nothing inside `<canvas>`, no code, tables, links' addresses or marks.
- Something the assistant says that was never written piece by piece, such as running out of budget, is said when it lands in the thread. Nothing is said twice.
- A new turn from you, spoken or typed, ends what was still being said.
- While you are speaking no new sound is made, so hearing you is never slowed. Sound already made plays on until the hold.
- **Its own voice is not you.** The microphone asks the browser for echo cancellation. As a second guard, a transcript whose words are mostly the words being spoken, or spoken in the last 1.2 s, is dropped.
- What is shown of a reply above the line stays up while it is being said, and fades 1.5 s after the voice ends, not five seconds after it was written.
- Only Opal's replies in the thread are said. Talks with helpers are text.

## Where it runs

| Part | Where | What |
|---|---|---|
| Detector | The page, an audio worklet | Silero VAD v6 through `@ricky0123/vad-web`. Its worklet, model and wasm ship with the app under `/ears/<version>/`, never from a CDN |
| Transcriber | A web worker | `onnx-community/cohere-transcribe-03-2026-ONNX` (Apache 2.0, 2B parameters, 14 languages) through Transformers.js on WebGPU at four bits. About 2.1 GB, fetched from Hugging Face the first time and kept by Opal (Kept models, below). It takes about 100 s to start every time, so `onnx-community/moonshine-base-ONNX` (English; 154 MB fetched on WebGPU, 123 MB on wasm, measured 2026-12-03) hears from the first seconds and the large model takes over when it is warm. With no graphics card, or if the large model fails, Moonshine goes on hearing, on wasm. A worker that does not start, or stops, ends the voice with a toast: nothing waits on it |
| Voice | A web worker, and Web Audio in the page | `onnx-community/Kokoro-82M-v1.0-ONNX` through `kokoro-js`, voice `af_heart`, 24 kHz. On WebGPU at full precision (326 MB, fetched once), else wasm at 8 bits (92 MB). Its voices are files beside the model |
| What is said | `packages/voice/src/speaking.ts` | Pure: the reply so far in, finished sentences out, and the echo check |
| Turn-taking | `packages/voice/src/turn-taking.ts` | Pure: time and transcripts in, draft, hold, release and turn out |
| Engine | `packages/voice/src/ears.ts` | Joins detector, transcriber and turn-taking. Both models are passed in, so it runs in a test |
| Page | `apps/web/src/stage/ears.ts`, `hear.worker.ts`, `mouth.ts`, `speak.worker.ts`, `voice.ts` | Loads the models, shows the draft and the hold, plays the voice, sends the turn |
| Daemon | `Services.chat(text, hatchling, context, heard)` | `heard` is the mark |
| Kept models | `apps/daemon/src/models/store.ts`, `serve.ts`, and `apps/web/src/stage/kept.ts` | Fetches each file once into Opal's folder and serves it to the page |

The setting is `ears` in `settings.json`: `live` (the default) or `local`. `speaks` is on by default, with `models.speak` and `speakVoice`. The words model is `models.hear`. Any Transformers.js speech model id works there, such as `onnx-community/whisper-large-v3-turbo`; only Cohere Transcribe loads behind Moonshine. A settings file that still names Moonshine, the first default, is read as the default.

## Kept models

The models are not in Opal's code. The first start of the voice on this computer fetches them, and no start after it fetches anything (owner, 2026-12-03).

- The daemon fetches each file once into its own folder: `~/.egg/models` in use, `.staging/models` in staging (one set for every staging workspace), or `EGG_MODELS_DIR`. The page asks the daemon, at `/api/models/<host>/<path>`, and never outside: `kept.ts` turns the libraries' addresses before they load.
- Two hosts only: `huggingface.co` for models and voices, `cdn.jsdelivr.net` for the runtime's wasm. A path is letters, digits and `@._+-` between slashes. Only Opal's own page may ask: an ask a browser marks as coming from another site is refused.
- Every browser and every address get the same copy. The hearing library keeps none of its own in the browser.
- A fetch belongs to the daemon, so closing or reloading the page does not stop it. A fetch that was cut, or a daemon that stopped, goes on from the last byte kept. The page reads a file while it comes in, so the ring follows the fetch.
- A file a model does not have is remembered as missing. A later start asks outside for nothing.
- A file that changed outside while a part of it was kept is let go and fetched whole on the next start.
- The first start fetches 154 MB before it hears (WebGPU), then 2.1 GB and 326 MB behind it.

## Numbers

| What | Value | Where |
|---|---|---|
| Speech, not speech | 0.5, 0.35 | `stage/ears.ts` |
| Quiet that ends a stretch | 600 ms | `stage/ears.ts` |
| Shortest speech | 250 ms | `stage/ears.ts` |
| Quiet that ends a turn, after the stretch | 700 ms | `TURN_PAUSE_MS` |
| Clear words that hold a reply | 3 | `CLEAR_WORDS` |
| Transcript of speech so far | Every 600 ms | `INTERIM_MS` |
| Longest stretch | 28 s | `MAX_SAMPLES` |
| Longest piece said at once | 20 words | `SAY_WORDS` |
| Quiet in the writing that ends a last sentence | 700 ms | `stage/voice.ts` |
| How long after a piece its echo is still expected | 1,200 ms | `ECHO_MS` |

## Not built

- **A model that judges the end of a turn** from the sound of it (Smart Turn v3, BSD-2). The pause alone decides today.
- **The drawer.** Cards come only from the thinker, so the first card is slower than with GPT-Live.
- **What is on screen** goes with the turn as it does for a typed turn: the page, the open record and the focus.
