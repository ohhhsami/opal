# Voice tone

How an assistant's voice sounds. Serves E7, E10, E14, E15, E16.

## What it is

- A pass over whichever voice speaks: GPT-Live ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)) or Kokoro on this computer ([25-local-ears.md](25-local-ears.md)). It sits between the voice and the speakers, in the page, so it works with no network.
- **Opal speaks plainly** (owner, 2026-12-03): the voice as it comes, no tone, and none can be set for it (`toneOf`).
- **A helper sounds like its personality** ([51-personality.md](51-personality.md), owner, 2026-12-06). Each personality names the tone that fits it, and a helper has its body's personality unless another was chosen. With no personality, cute. Nothing asks.
- **Asked only for a different body.** When an assistant makes a creature that is not one of Opal's own ([37-creatures.md](37-creatures.md), Making one), it asks what it should sound like, with the picker below.
- Kept in the assistant's file as `tone`, only when the owner picked one that is not its personality's. Left out, its personality's tone (`toneFor`). Choosing a personality clears it, so the voice follows again.
- The voice wears the tone of the assistant that has the floor ([26-several-at-once.md](26-several-at-once.md)). One voice, many assistants: a helper given the floor sounds like itself.

## The picker

- The voice's name, which opens a panel floating over the page. It shows in two places: on a helper's sheet, under its name, and on the turntable while a helper's body is being made. An assistant's sheet opens from Details on its row in the list the blob by the line opens, and from Details on its growth. An assistant sets the one the owner picked when making a creature with `creature` voice.
- Cute voices on the first line, the others on the second. Pressing one picks it and says "Hi! I'm so happy to see you." in it.
- Under them, the lines to hear it say: three greetings and one whole sentence. Pressing a line says it in the voice picked.
- The lines are said once by Kokoro with Opal's own voice and kept as small sound files (`apps/web/src/stage/voice-samples/`, about 360 KB), so every tone is heard at once, offline, with either engine. `node apps/web/scripts/voice-samples.ts` says them again after the lines change.
- `VoicePicker` stands alone, for the making of a creature.

## How it sounds

| Tone | Made of |
|---|---|
| Cute | Pitch up four semitones, a little brighter |
| Bright | Pitch up six semitones, a lilt (the pitch rising and falling a third of a semitone, about five times a second), brighter |
| Soft | Pitch up two and a half semitones, warmer, the top rounded off |
| Tiny | Pitch up eight semitones, no low end |
| Plain | No pass |
| Goblin | Pitch up five semitones, soft clipping, a nasal peak near 1.7 kHz, no low end |
| Orc | Pitch down about seven semitones, heavy clipping, more low end, darker top |
| Robot | Ring modulation at 55 Hz and a short metal echo |
| Pixel | Five bits, a sixth of the sample rate, slightly up |
| Glitch | About three events a second: a stutter, a dropout or a pitch bend, and slightly fewer bits |

Every tone is levelled near plain and ends in a limiter, so none clips.

## How it is built

- `packages/voice/src/tone-dsp.ts`: the sound work, one class, no imports. Pitch is two taps on a delay line, each faded in and out, so it adds about 45 ms and moves formants with pitch: a smaller or larger creature, not the same throat higher.
- `packages/voice/src/tone.ts`: the tones as numbers, and the chain: an AudioWorklet (the class sent as its own source, through a blob address), then Web Audio's own clipping, filters, echo and limiter. Until the worklet loads, the voice is plain.
- Kokoro: the mouth's sound goes analyser, tone, speakers. The level is read before the tone, so the face moves the same in every tone.
- GPT-Live: on plain, the remote stream plays from an audio element as before. With a tone, which is now the default, that element is muted and the stream goes through the chain. The element stays because Chrome has needed one playing for Web Audio to hear a remote stream. Back on plain, the stream leaves the chain, so it is never heard twice. The chain's output is played through a WebRTC call inside the page (`packages/voice/src/loopback.ts`), so Chrome's echo cancellation hears it as it hears a call; without RTCPeerConnection it plays directly.
- A tone is a handful of numbers, so more are one more row in `TONES`.

## Not yet

- A phone call ([40-calls.md](40-calls.md)). The pass runs in the page and a call's sound never passes through Opal, so on a call an assistant has GPT-Live's own voice.
- Echo cancellation with GPT-Live through the in-page call: not yet heard through a real loudspeaker and microphone. Cute being the default makes this the usual path.
- Formant-keeping pitch (a squeaky voice that is still the same throat). Not needed for creatures.
