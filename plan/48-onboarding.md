# 48 Onboarding

What this file decides: what the owner sees and does the first time Opal opens, before there is a room. Four steps over one scene that grows with them. Serves E2, E14, E15 and E16 in [00-brief.md](00-brief.md). Signing in to a model is owned by [28-cloud-sign-in.md](28-cloud-sign-in.md), the voices by [07-stage-voice-canvas.md](07-stage-voice-canvas.md) and [25-local-ears.md](25-local-ears.md), channels by [23-channels.md](23-channels.md), apps by [41-app-events.md](41-app-events.md).

## When it shows

- The daemon's status says `onboarding: true` until setup has finished. The page shows setup when there is no workspace or that flag is set, and nothing else of the app.
- The step reached is kept in settings (`onboarding.step`), so a reload or a restart comes back to it.
- Setup already finished on an older build is never shown again: a workspace with no `onboarding` record is past it.

## The four steps

In this order, the owner's (2026-12-05). Each is a list of at most four bullets: one sentence each, a sign in front, the one to do now lit, a button on it when there is something to press. A bullet is done only when Opal has checked it, never because a button was pressed (E16).

| # | Step | Bullets | Checked by | May be skipped |
|---|---|---|---|---|
| 1 | Model | The agent is installed. Sign in. Opal answers. | The bundled program is found; the program's own word on who is signed in; one short question answered by it | No |
| 2 | Voice | On this Mac: allow the microphone, install the voice models, say hello, Opal says hello back. GPT-Live: paste the OpenAI key, allow the microphone, say hello. | The browser's permission; the models loaded; words heard (on this Mac) or a voice loud enough for long enough (GPT-Live); OpenAI taking the key | Yes |
| 3 | Connections | Give Opal a cloud on Cloudflare. Pair a chat app. Connect your apps. | The worker answering; a channel paired; an app signed in to | Yes |
| 4 | Your name | One field, and Begin. | Not empty | No |

- **Next** is lit only when every bullet of the step is done. Before that the button says Skip on steps 2 and 3, and is off on step 1.
- **Back** goes one step back and keeps what was done.
- The workspace is made unasked at step 3, named Home: channels and apps belong to one. The owner is not asked to name it.
- At Begin the name is kept, Opal's light fills the view to white, and the room opens on that white.

### Model

Three cards, one chosen. No card is called best: each says one strength and one price, with a plus and a minus sign (the owner, 2026-12-06).

| Card | Strength | Price |
|---|---|---|
| Claude | Carries on to your cloud computer | Pictures and live voice need OpenAI |
| ChatGPT | Best pictures and live voice | Cloud computers sign in again |
| API | No subscription needed | Paid by use, costs more |

- Chosen before the owner chooses (`firstModel`): a subscription already signed in, either maker's. Paying by use only when it is the one sign-in there is. With nothing signed in, Claude.
- Claude Code and Codex ship inside Opal. The first bullet says so ("Built into Opal, nothing to do") and there is nothing to install.
- Sign in opens a terminal in the sheet running the maker's own program, unmodified: `claude auth login`, `codex login`, or Claude Code's Console sign-in. Opal never sees or holds the sign-in; it asks the program afterwards. The limits are in file 28.
- While the terminal is open only the chosen card is shown, so the sheet fits.
- "Opal answers" asks the signed-in agent for one word. A failure shows the agent's own reason and Try again.

### Voice

Two cards, the same way.

| Card | Strength | Price |
|---|---|---|
| On this Mac | Private, nothing to pay | A download first |
| GPT-Live | Most natural, talks live | OpenAI key, paid by use |

- With no OpenAI key saved, On this Mac is chosen.
- The key is asked of OpenAI itself (`GET /v1/models`) before it is kept. A value that is not shaped like a key is refused on the Mac and sent nowhere.
- The scene's light follows the microphone and Opal's voice.

### Connections

- The cloud comes first: chat apps and other apps reach Opal through it. Set up runs the same setup as Settings ([09-cloud-halves.md](09-cloud-halves.md)).
- Pair a chat app and Connect your apps open the rows from Settings inside the sheet, unchanged. Without a cloud they say "Needs the cloud".

## The scene

One WebGL scene the whole view wide, `@egg/shell/genesis`, drawn with three.js TSL on WebGPU, on WebGL2 where there is none. Nothing in setup is a flat picture: the signs in front of the bullets, the beads that count the steps and the plus and minus on the cards are drawn by a shader too (`onboarding/glyphs.ts`, one hidden WebGL canvas copied to each sign).

One number, 0 to 4, moves everything. Each bullet done moves it on by its share of the step, so the scene changes with every thing the owner does.

| At | What is seen | Reached |
|---|---|---|
| 0 | Loose stars, far off | Setup opens |
| 1 | They have gathered into a spiral galaxy of a million stars | The model answers |
| 2 | The galaxy has fallen in to a pearly planet | The voice is heard |
| 3 | The pearl is Opal, in its own colours | Connections |
| 4 | The view has gone round behind Opal: a giant person holds it over an open palm | The name |

- **The stars** are one instanced sprite: 1,000,000 on WebGPU, 300,000 on WebGL2. When frames run slow the scene draws fewer, each a little brighter, and gives them back when a slow stretch passes.
- **The giant** is a silhouette with no face: head, shoulders, chest, one arm and an open hand under Opal. Neither a man nor a woman. Its skin is night sky, dark with slow clouds of Opal's colours and a pale line of light along every edge, and inside it are 640,000 stars (220,000 on WebGL2), in bands and clouds as a night sky has them. It is a shape of Opal's own, after no character.
- **The view** follows one hand-written path (`genesis/rig.ts`) and moves like something heavy: no start or stop to see. The pointer leans it a little.
- **Glow, grain and a darker edge** are one pass after the scene.
- The subject stands aside for the sheet: to the right when the sheet is beside it, up by half the sheet's height when the sheet is below.
- **Reduced motion**: the scene cuts from one moment to the next and keeps nearly still.
- **No WebGL at all**: the sky is three pools of Opal's colours in CSS, and setup works the same.

## The sheet

- Opal's own sheet in its night colours: the dark tokens, the sheet surface, `.egg-button`, `.well`, the display face for the title. No colours of its own ([04-ui-library.md](04-ui-library.md)).
- It is dark because the sky is. It is the one dark screen an owner in the light theme sees, and it ends in white.
- Left of the subject, middle of the height, 440 wide. Under 820 wide it sits at the bottom, at most 64% of the height.
- Words: the step's name, the cards, the bullets, a button. Nothing explains (E16).

## Where it is

| | |
|---|---|
| `packages/shell/src/genesis/` | The scene: `mount` (the loop and the one number), `stars`, `planet`, `figure` and `surface` (the giant's shape), `body` (its skin), `giant` (its stars), `sky`, `rig` |
| `packages/shell/demo/genesis.html` | The scene alone, with a slider |
| `apps/web/src/onboarding/` | The sheet: `Onboarding` (the order and the scene), a file per step, `Bullet` (bullets and cards), `glyphs` (the signs) |
| `apps/daemon/src/onboarding.ts` | `GET` and `POST /api/onboarding`, and under it `/reply`, `/openai`, `/workspace`, `/finish` |
| `apps/daemon/src/runs/claude-sign-in.ts` | Asking Claude Code who is signed in |

## Not in setup

- The Decision API ([05-agent-runtime.md](05-agent-runtime.md)): Settings, Model keys. Judges fall back to their callers' own rules until one is chosen.
- Budgets, the Claude token for cloud assistants, phone calls: Settings.

## Proven, and not

Proven 2026-12-06 in headless Chrome on the Mac's GPU, against a private daemon with a stand-in agent, the sign-in terminal and the model's answer faked: every step and bullet state, both layouts, back and forward, the flat fallback, Begin through to the room; 1,000,000 stars at 60 frames a second on WebGPU, 50 to 60 with the giant. `apps/daemon/test/onboarding.test.ts`, `packages/shell/test/genesis.test.ts`.

Not proven: a real sign-in from the sheet's terminal, a real OpenAI key, a spoken hello to the voice on this Mac (a test tone is not speech), the cloud set up from here, WebGL2 on a machine without WebGPU.
