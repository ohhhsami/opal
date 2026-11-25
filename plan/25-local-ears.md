# 25 Local ears

What this file decides: the other way to talk to a hatchling by voice, with nothing hosted. A voice detector and a transcriber run on this computer. They hear you and speak nothing. Serves E10 and E15 in [00-brief.md](00-brief.md). The hosted voice is in [07-stage-voice-canvas.md](07-stage-voice-canvas.md).

## What it is

Settings has one switch, Voice: GPT-Live or This Mac. This Mac needs no key and costs nothing to listen.

| | GPT-Live | This Mac |
|---|---|---|
| Hears | OpenAI | Silero VAD and Moonshine, in the page |
| Answers | The voice, then the drawer, then the thinker | The thinker, directly |
| Speaks | Yes | No. The reply is text: the caption above the line, then bubbles |
| Key | OpenAI | None |

Everything else is the same: the pill at the foot of the window, mute, end, the chime when it starts to listen, your words shown as you say them, typing with "/".

## A turn

1. The detector hears speech start and end. A stretch ends after 0.6 s of quiet.
2. Each finished stretch is transcribed. While you are still speaking, what you have said so far is transcribed every 0.6 s and shown as your draft.
3. When 0.7 s more passes with no new speech and every transcript is in, the stretches are joined and sent as one turn to the thinker. That is about 1.3 s after you stop. Speaking again inside that time carries the turn on.
4. The turn goes where a typed turn goes: `POST /api/chat`.

Sounds are not turns. A transcript that is only a bracketed sound, a filler, or the phrases a transcriber writes for silence is dropped.

## Talking over a reply

A reply is in flight while the first hatchling's run is running or checking. A run waiting on a question is not a reply: an answer to it is an ordinary turn.

1. You start to speak while a reply is being written. Nothing changes yet.
2. Once three different words are heard, the reply is **held**: what is shown of it stops where it was and dims. The run goes on writing underneath.
3. If it was a noise or a word or two, the hold lets go and the reply shows again, caught up.
4. When you finish, your words are sent with the **mark**: the reply as far as it had been written when the hold began.
5. The daemon stops the run in flight, keeps the reply up to the mark in the thread ending in "…", adds your words, and starts a new turn in the same session. That turn is told how far the reply had got and to go on from what you said.

Fewer than three words over a reply never interrupt it. To stop a reply with one word, use the stop button.

If the reply ends while you are still speaking, your words are an ordinary turn that still carries the mark.

## Where it runs

| Part | Where | What |
|---|---|---|
| Detector | The page, an audio worklet | Silero VAD v6 through `@ricky0123/vad-web`. Its worklet, model and wasm ship with the app under `/ears/<version>/`, never from a CDN |
| Transcriber | A web worker | `onnx-community/moonshine-base-ONNX` through Transformers.js, on WebGPU, else wasm. English. The model, about 60 MB, is fetched from Hugging Face the first time and kept by the browser. Transformers.js fetches its own wasm the same way |
| Turn-taking | `packages/voice/src/turn-taking.ts` | Pure: time and transcripts in, draft, hold, release and turn out |
| Engine | `packages/voice/src/ears.ts` | Joins detector, transcriber and turn-taking. Both models are passed in, so it runs in a test |
| Page | `apps/web/src/stage/ears.ts`, `hear.worker.ts`, `voice.ts` | Loads the models, shows the draft and the hold, sends the turn |
| Daemon | `Services.chat(text, hatchling, context, heard)` | `heard` is the mark |

The setting is `ears` in `settings.json`: `live` (the default) or `local`. The model is `models.hear`. Any Transformers.js speech model id works there: `onnx-community/whisper-large-v3-turbo` for other languages, at about ten times the size.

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

## Not built

- **Speaking.** Open models that would do it, by size: Kokoro 82M (Apache 2.0, a Transformers.js build exists, sentence by sentence), Pocket TTS (MIT, about 200 ms to first sound on a laptop CPU, browser builds are community ports). With a spoken reply the mark becomes the last sentence spoken, and the microphone needs echo cancellation it does not need today.
- **A model that judges the end of a turn** from the sound of it (Smart Turn v3, BSD-2). The pause alone decides today.
- **The drawer.** Cards come only from the thinker, so the first card is slower than with GPT-Live.
- **What is on screen** goes with the turn as it does for a typed turn: the page, the open record and the focus.
