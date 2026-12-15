# 25 Local ears

This file covers voice on this computer. Speech detection, transcription and synthesis run on the Mac. The assistant can send text to its configured model provider. Serves E10 and E15 in [00-brief.md](00-brief.md). The hosted voice is in [07-stage-voice-canvas.md](07-stage-voice-canvas.md).

## What it is

Settings, General has one switch, Voice: GPT-Live or This Mac. This Mac needs no key and costs nothing to listen.

| | GPT-Live | This Mac |
|---|---|---|
| Hears | OpenAI | Silero VAD and Cohere Transcribe, in the page |
| Answers | The voice, then the drawer, then the thinker | The thinker, with a short spoken reply in parallel when Speaks is on |
| Speaks | Yes | Yes, with Kokoro, or text only: the Speaks switch under Voice |
| Key | OpenAI | None |

Everything else is the same: the pill at the foot of the window, mute, end, the chime when it starts to listen, your words shown as you say them, typing with "/".

**Keep both models warm** (E9, E10). As soon as the studio opens, load Silero, the transcriber and Kokoro in parallel, even with GPT-Live selected or Speaks off. The workers practise on silence and a short sentence that is never played. Each session gets its own detector, microphone, reply queue and playback. The model workers stay loaded across End voice and mode changes. Retry a stopped worker in the background. Only the selected voice listens and only Speaks permits local replies aloud.

Until it can hear, the loading veil is up ([07-stage-voice-canvas.md](07-stage-voice-canvas.md), Connecting). Its ring shows how much of the small words model has been fetched, the first time. The large model and the voice load behind it and are not waited for.

## A turn

1. The detector hears speech start and end. The line shows “Hearing you” when speech starts, including during work. A stretch ends after 0.6 s of quiet.
2. Each finished stretch is transcribed. While you are still speaking, what you have said so far is transcribed every 0.6 s and shown as your draft.
3. When 0.7 s more passes with no new speech and every transcript is in, the stretches are joined and sent as one turn to the thinker. That is about 1.3 s after you stop. Speaking again inside that time carries the turn on.
4. The page submits the transcript once through `POST /api/chat` with the thread, the assistant and the screen context. The thinker starts work with a reminder that names can be misheard. With the local voice ready, a fast answer can start alongside it. An answer that only needs the current page name or focused label can come directly from the snapshot.

If the local transcriber loses its graphics device, Opal retries the same speech with a fallback. After five seconds without microphone frames, the line shows “No audio from the microphone”. Six seconds waiting for a finished stretch’s words shows “Still transcribing…”. Both offer Retry and clear when the signal or words return. Quiet frames count as a working microphone. Muting clears the warning (E10, E16). If transcription or reopening the microphone fails, the mic shows the failure and offers a retry (E10).

If the detector heard speech and the final transcript is blank, Opal says it couldn’t make out the words and keeps listening. Filtered echo and noise stay quiet. Sounds are not turns. A transcript that is only a bracketed sound, a filler, or the phrases a transcriber writes for silence is dropped.

## Talking over a reply

A reply is in flight while the run of the assistant with the floor is running or checking, and while it is still being said. A run waiting on a question is not a reply: an answer to it is an ordinary turn.

1. You start to speak while a reply is being written. Nothing changes yet.
2. Once three different words are heard, the reply is **held**: what is shown of it stops where it was and dims, and the voice stops mid-word. The run goes on writing underneath.
3. If it was a noise or a word or two, the hold lets go: the reply shows again, caught up, and the voice carries on from where it stopped.
4. When you finish, your words are sent with the **mark**: the reply as far as it had been said when the hold began, up to and with the piece being spoken. With Speaks off, as far as it had been written.
5. The daemon stops the run in flight, keeps the reply up to the mark in the thread ending in "…", adds your words, and starts a new turn in the same session. That turn is told how far the reply had got and to go on from what you said.

Step 5 is the turn that steers. Words that are plainly something else, or that ask to go first, leave the run alone or put it down instead ([26-several-at-once.md](26-several-at-once.md)). The assistant heard and said is the one with the floor, and a turn that calls another by name gives it the floor.

A short follow-up can interrupt when its final transcript is a question. Other one- or two-word asides let the reply continue. Silent background work leaves the floor open. To stop a reply with one word, use the stop button.

If the reply ends while you are still speaking, your words are an ordinary turn that still carries the mark.

## Speaking

- A slow speaking model shows “Still preparing reply audio…” after six seconds waiting for sound. A failed model or suspended playback shows the reason on the line with Retry. The microphone keeps listening and the written reply stays in the thread (E10, E16).
- One turn has one playback queue. The fast model can answer from the recent conversation. The thinker can supply the actual answer first.
- The reply is said as it is written, a sentence at a time. A sentence of more than about 20 words is said in pieces, split at a comma where there is one, so the first sound comes soon and a hold lands close to where you came in.
- A last sentence is said once nothing more has been written for 0.7 s, so "Building it now." is not kept back while a tool runs.
- Only words are said: nothing inside `<canvas>`, no code, tables, links' addresses or marks.
- Something the assistant says that was never written piece by piece, such as running out of budget, is said when it lands in the thread. Nothing is said twice.
- A new turn from you, spoken or typed, ends what was still being said.
- While you are speaking no new sound is made, so hearing you is never slowed. Sound already made plays on until the hold.
- **Its own voice is not you.** The microphone asks the browser for echo cancellation. As a second guard, a transcript that repeats a continuous phrase being spoken, or spoken in the last 1.2 s, is dropped. A question that rearranges those words or a correction that changes a word goes through.
- What is shown of a reply above the line stays up while it is being said, and fades 1.5 s after the voice ends, not five seconds after it was written.
- The assistant with the floor speaks. Changing threads, changing the speaker or ending voice discards pending speech from the old turn.

## Faster spoken replies (E10, E16)

Luna Instant routes the thinker after STT, alongside the quick spoken reply. Saved acknowledgments and TTS do not wait for routing ([59-model-routing.md](59-model-routing.md)).

The Mac transcribes once. The page gives the turn an ID before submission. The daemon claims it once in SQLite and starts the thinker. A separate, tool-free request can return one spoken line. Only the thinker decides and performs actions. The fast model is Luna with an OpenAI key, or Haiku through the signed-in Claude agent, at low effort. It receives the latest twelve saved bubbles in this thread or helper talk, including quick replies that played, the words being interrupted, the screen labels and the new transcript. Long bubbles keep their beginning and end. The thinker also gets the recent fast replies the user heard. The model writes its own spoken words, including for screen questions. It answers a follow-up directly when it has the details. For a progress question it also sees the active helpers, their current steps and requests waiting in that conversation. For work that needs tools, it can share a useful detail it already knows or leave the reply to the thinker. A missing provider, timeout or unusable reply also leaves the turn with the thinker.

The browser picks one line for Kokoro. When playback starts, the chat shows the exact quick reply in an assistant bubble immediately after the user’s transcript. The line stays in that conversation when reopened (E10). An interim line can be followed by a question, a confirmed result or a failure. Local echo detection and the interruption mark include the words that actually played. A streamed conversational answer can begin at a phrase boundary. Work that needs a decision waits for the thinker's result.

| At the moment audio would play | What the user hears |
|---|---|
| The thinker has an answer, question or confirmed result before the fast line starts | Play the thinker's response once. Drop the pending fast line, including any synthesized buffer. |
| A complete fast answer has already been heard | Close speech for that answer. A later paraphrase stays silent. A material correction gets one explicit correction. |
| An interim line has already been heard | Speak again for a confirmed outcome, a necessary question or a failure. Suppress another acknowledgment, restatement or progress line. |
| The fast model has insufficient context or fails | The thinker's answer goes through the same playback queue as soon as it is ready. |

The warm target is a median of **3 seconds or less** from transcript ready to first useful audio. Browser Performance marks beginning with `opal.voice.<turn-id>.` separate the transcript, thinker text, speakable phrase, prepared audio, playback and run completion. Measure actual answer audio separately from interim audio.

### Staging measurements, 2026-12-04

- In the built app in Chrome, a recorded microphone asked “Which page am I on?” Moonshine transcribed it. Kokoro started playing “The studio” **0.56 s after the final transcript**. The scripted thinker returned later and produced no second spoken answer.
- Ten warm page and focus requests through the daemon and the built Kokoro worker reached Web Audio playback in **0.37 s median, 0.45 s at the 95th percentile**. These were short answers resolved from the screen on this Mac. The clock ends at audio playback start in Chrome.
- With recorded speech asking to move a review, the built app played one interim line and one result using scripted model replies and real local STT and TTS. Tests also exercise the thinker winning first, a late synthesized line, duplicate submissions and events, interruption, provider failure and a clarification.
- A matched before-and-after comparison with a live decision model is outstanding. The isolated staging profile had no Claude login or OpenAI API key. Those timings measured the former screen-label shortcut. Playback latency for the conversation-aware model is unmeasured.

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

The models are not in Opal's code. The studio fetches them in the background once and uses the kept files after that.

- The daemon fetches each file once into its own folder: `~/.egg/models` in use, `.staging/models` in staging (one set for every staging workspace), or `EGG_MODELS_DIR`. The page asks the daemon, at `/api/models/<host>/<path>`, and never outside: `kept.ts` turns the libraries' addresses before they load.
- Two hosts only: `huggingface.co` for models and voices, `cdn.jsdelivr.net` for the runtime's wasm. A path is letters, digits and `@._+-` between slashes. Only Opal's own page may ask: an ask a browser marks as coming from another site is refused.
- Every browser and every address get the same copy. The hearing library keeps none of its own in the browser.
- A fetch belongs to the daemon, so closing or reloading the page does not stop it. A fetch that was cut, or a daemon that stopped, goes on from the last byte kept. The page reads a file while it comes in, so the ring follows the fetch.
- A file a model does not have is remembered as missing. A later start asks outside for nothing.
- A file that changed outside while a part of it was kept is let go and fetched whole on the next start.
- The first WebGPU start fetches 154 MB for hearing and 326 MB for speaking in parallel. The larger 2.1 GB transcriber loads behind the small one.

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

## The first pause (E10, E16)

Every accepted spoken turn in This Mac gets an acknowledgment (E10). The page sends its draft and the previous dialogue bubble to the configured decision API (Jev, Clef or OpenAI Decisions). The judge interprets the meaning, tone and intent and chooses a reaction category. Within a voice session, each category cycles through five short recordings. Each line uses ordinary spoken words that the synthesizer can pronounce clearly. Only a played or captioned line advances its category. The categories cover questions, greetings, requests, agreement, preferences, corrections, complaints, worries, disappointments, celebration, gratitude and neutral listening. Any wording or language can reach the judge. A revised draft discards a stale choice.

With Speaks set to Aloud, a ready decision can play at the first confirmed pause. If the judge is unavailable, declines or misses submission, Opal uses the next neutral line, starting with “I hear you.” Text mode or unavailable playback shows the acknowledgment as a caption. A submitted turn starts work on time and keeps the acknowledgment in its conversation. Reply audio waits for the clip to finish. New words from the microphone can interrupt it. A detector start or a revision to the same transcript lets it play on. Each submitted voice turn has its own ID, including when the user asks the same question again. GPT-Live handles its own acknowledgments.

Verified in staging Chrome with a recorded request to move Friday’s review. A scripted decision selected “Got it” and Web Audio started the saved clip before the page submitted the turn. In a timed Moonshine run the clip began 103 ms before submission. One separate run hit a browser WebAssembly memory error before submission. Live provider latency and a real microphone remain unmeasured.
