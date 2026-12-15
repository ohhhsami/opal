# 48 Onboarding

What this file decides: what the owner sees and does the first time Opal opens, before there is a room. Four steps over one scene that grows with them. Serves E2, E14, E15 and E16 in [00-brief.md](00-brief.md). Signing in to a model is owned by [28-cloud-sign-in.md](28-cloud-sign-in.md), the voices by [07-stage-voice-canvas.md](07-stage-voice-canvas.md) and [25-local-ears.md](25-local-ears.md), channels by [23-channels.md](23-channels.md), apps by [58-connections.md](58-connections.md), where they live with no cloud by [50-shared-reach.md](50-shared-reach.md).

## When it shows

- The daemon's status says `onboarding: true` until setup has finished. The page shows setup when there is no workspace or that flag is set, and nothing else of the app.
- The step reached is kept in settings (`onboarding.step`), so a reload or a restart comes back to it.
- Setup already finished on an older build is never shown again: a workspace with no `onboarding` record is past it.

## The four steps

In this order, the owner's (2026-12-05). Each is a list of at most four bullets: one sentence each, a sign in front, the one to do now lit, a button on it when there is something to press. A bullet is done only when Opal has checked it, never because a button was pressed (E16).

| # | Step | Bullets | Checked by | May be skipped |
|---|---|---|---|---|
| 1 | Model | The agent is installed. Sign in. Opal answers. On API: OpenAI key. Anthropic key. Opal answers. | The bundled program is found; the program's own word on who is signed in, or each maker taking its key; one short question answered by it | No |
| 2 | Voice | On this Mac: allow the microphone, install the voice models, say hello, Opal says hello back. GPT-Live: paste the OpenAI key, allow the microphone, say hello. | The browser's permission; the models loaded; words heard (on this Mac) or a voice loud enough for long enough (GPT-Live); OpenAI taking the key | Yes |
| 3 | Connections | Sign in to Opal. Pair a chat app. Connect your apps. Add a card. | An Opal account linked; a channel paired; an app or a site connected; a card in the wallet | Yes |
| 4 | Your name | One field, Settings' Look under it (colour, mode, type, density, times, degrees), and Begin. | Not empty | No |

- **Next** is lit only when every bullet of the step is done. Before that the button says Skip on steps 2 and 3, and is off on step 1.
- **Back** goes one step back and keeps what was done.
- A bullet's button that opens something opens it in a pop-up over the whole view, the app's own sheet (the owner, 2026-12-06): the sign-in terminal, a chat app, apps, the card's form. The steps stay as they are under it. Its cross and Escape shut it; in the terminal Escape goes to the program.
- The workspace is made unasked at step 3, named Home: channels and apps belong to one. The owner is not asked to name it.
- At Begin the name is kept, Opal's light fills the view to white, and the room opens on that white.
- The look on step 4 is the same rows as Settings (`views/LookFields.tsx`), the owner, 2026-12-07. A colour picked there turns the sheet, the sky, Opal, the giant and the signs to it at once, by a second of easing (`onboarding/palette.ts`: Opal's four colours for each accent). The type and density turn the sheet too. The mode waits for Begin, since the sheet is dark on purpose. Times and degrees are kept on this computer at once; the rest goes to the workspace's `egg.json` at Begin.

### Model

Three cards, one chosen. No card is called best: each says one strength and one price, with a plus and a minus sign (the owner, 2026-12-06).

| Card | Strength | Price |
|---|---|---|
| Claude | Carries on to your cloud computer | Needs Pro or Max |
| ChatGPT | Works on every plan, Free too | Cloud computers sign in again |
| API | No subscription needed | Paid by use, costs more |

- Chosen before the owner chooses (`firstModel`): a subscription already signed in, either maker's. Paying by use only when it is the one sign-in there is. With nothing signed in, Claude.
- Claude Code and Codex ship inside Opal. The first bullet says so ("Built into Opal, nothing to do") and there is nothing to install.
- Sign in opens a terminal in a pop-up running the maker's own program, unmodified: `claude auth login` or `codex login`. Opal never sees or holds the sign-in; it asks the program afterwards. The limits are in file 28.
- **API** (the owner, 2026-12-07): no sign-in. A box per maker's key, OpenAI then Anthropic, split as Settings is, each open and checked with its maker (`GET /v1/models`) before it is kept. Either key is enough. Claude Code thinks on an Anthropic key, Codex on an OpenAI key alone (Settings `byKey`, `runs/by-key.ts`); with a subscription chosen, keys stay out of the helpers' way. `KeyBullet.tsx`.
- The pop-up shuts itself when the program ends signed in. Shut by hand, Opal asks who is signed in again.
- "Opal answers" asks the signed-in agent for one word. A failure shows the agent's own reason and Try again.
- **Which plan** (the owner, 2026-12-07). Claude's comes from `claude auth status`, ChatGPT's from Codex's own app server (`account/read`, file 28). Claude Free has no Claude Code: its bullet fails with "Needs Pro or Max" and Switch, and it is never chosen first. ChatGPT Free and Go are allowed, marked Small limits.
- **Who does what** (the owner, 2026-12-07). Next, with all three bullets done, turns the step to a row per role in place of the cards and bullets, still Model and the same bead; Next again goes to Voice, Back to the bullets. The rows there are Thinking (Claude, ChatGPT or API, with the plan under it and Small limits on ChatGPT Free and Go; one not signed in on this Mac, API with no key, or Claude Free, cannot be picked), At a limit (the other maker, if signed in, or Wait; not on API), Cloud (Claude with a shared token, ChatGPT through Codex CLI on each computer, or the named API for each saved key, following the model until set), Image generation (read-only, Available or Unavailable) and Voice (On this Mac or Live). Image generation is available with a saved OpenAI key or a ChatGPT sign-in with image generation enabled in Codex (`chatgpt.images`). Live voice checks the key or `chatgpt.live` separately ([28-cloud-sign-in.md](28-cloud-sign-in.md)). Keys go in the API card's boxes only (the owner, 2026-12-07). Thinking and Voice save as the cards do; At a limit and Cloud save to Settings. A voice picked here stands on the Voice step. In the rehearsal nothing is saved. `abilities.ts`, `Abilities.tsx`, `KeyBullet.tsx` (the voice step's key bullet too).

### Voice

Two cards, the same way.

| Card | Strength | Price |
|---|---|---|
| On this Mac | Private, nothing to pay | A download first |
| GPT-Live | Most natural, talks live | OpenAI key, paid by use; or the ChatGPT plan, when it opens live voice |

- With no OpenAI key saved, and a sign-in that does not open live voice, On this Mac is chosen. When the sign-in opens it, GPT-Live has no key bullet.
- The key is asked of OpenAI itself (`GET /v1/models`) before it is kept. A value that is not shaped like a key is refused on the Mac and sent nowhere.
- The scene's light follows the microphone and Opal's voice.

### Connections

- Opal sign-in is one bullet in Connections, alongside chat apps, apps and the card (the owner, 2026-12-15), never a separate first-launch gate or a fifth step. It says "Use all of Opal, including websites, payments and cloud helpers." Sign in opens the shared service’s account page; a saved account marks it done. The bullet is checked only after the daemon reports the linked account. Errors offer Try again, a blocked browser tab has Open sign-in, and returning from the browser updates the row. The shared address ships with Opal. No Cloudflare sign-in or deploy button is offered here. Personal cloud setup stays optional in Settings. Opal sign-in enables payments and website sessions (E2, E8, E16).
- Pair a chat app and Add a card open the rows from Settings in a pop-up, unchanged. Connect your apps opens the Apps page itself ([58-connections.md](58-connections.md)), over the whole view, with no way back to Settings: its cross and Escape return to the step. The card's opens straight on its form when there is no card, and shuts when the card is added or Cancel is pressed. Chat apps and apps open with no cloud, and say "Kept on Opal's shared cloud". The Apps page offers Opal sign-in directly for a website when needed.
- Under the apps bullet, Gmail, Google Drive, Google Calendar and Amazon open their browser sign-in panel in Apps (E2, E16). Notion, Todoist and Dropbox appear when present in Opal's catalog. An unconnected catalog app with a sign-in page opens it at once. One with a key, or one already connected, opens the Apps page on it. All opens the page. A connected app shows a white tick in a solid green circle in the icon slot. No extra status text (E16). `onboarding/AppChips.tsx`.
- Apps is done when any app or site is connected, by any of the three ways in 58: a catalog app, a Composio app signed in to (its key alone is not enough), or a website login (`anyConnected` in `views/useApps.ts`). The card opens after Opal sign-in or with a personal deployment. Until then its information hint says "Sign in to Opal first". A pop-up is never shown for something that cannot be set up yet.
- The first three bullets have a line under them saying why each is worth having, since none is needed (the owner, 2026-12-06): Opal sign-in, "Use all of Opal, including websites, payments and cloud helpers."; a chat app, "Talk to Opal from your phone."; apps, "Opal reads them and acts there."; the card keeps its explanation in its information hint. The line goes when the bullet is done, and gives way to a note on how it stands.
- The card row is just "Add a card", a small ⓘ and its action when available. Its explanation and which-card rule ([44-wallet.md](44-wallet.md)) appear only on hovering, focusing or tapping ⓘ (the owner, 2026-12-15, E16). The hint opens above the sheet, supports Escape and does not enlarge the row. The card form keeps the rule above the number.

## The scene

One WebGL scene the whole view wide, `@egg/shell/genesis`, drawn with three.js TSL on WebGPU, on WebGL2 where there is none. Nothing in setup is a flat picture: the signs in front of the bullets, the beads that count the steps and the plus and minus on the cards are drawn by a shader too (`onboarding/glyphs.ts`, one hidden WebGL canvas copied to each sign). The one exception is Opal's own mark, below.

One number, 0 to 4, moves everything. Each bullet done moves it on by its share of the step, so the scene changes with every thing the owner does.

| At | What is seen | Reached |
|---|---|---|
| 0 | Loose stars, far off | Setup opens |
| 1 | They have gathered into a spiral galaxy of a million stars | The model answers |
| 2 | The galaxy has fallen in to a pearly planet | The voice is heard |
| 3 | The pearl is Opal, in its own colours | Connections |
| 4 | The view has gone round behind Opal: a giant person holds it over an open palm | The name |

- **The stars** are one instanced sprite: 1,000,000 on WebGPU, 300,000 on WebGL2. When frames run slow the scene draws fewer, each a little brighter, and gives them back when a slow stretch passes.
- **Each star goes round at its own speed**, faster the nearer the middle (the owner, 2026-12-06). The arms are not made of fixed stars: they are where stars crowd and brighten as they pass through, and they turn slower than any star, so they never wind up.
- **The giant** is a silhouette with no face: head, shoulders, chest, one arm and an open hand under Opal. Neither a man nor a woman. Its skin is night sky, dark with slow clouds of Opal's colours and a pale line of light along every edge, and inside it are 640,000 stars (220,000 on WebGL2), in bands and clouds as a night sky has them. It is a shape of Opal's own, after no character.
- **The view** follows one hand-written path (`genesis/rig.ts`) and moves like something heavy: no start or stop to see. The pointer leans it a little.
- **Glow, grain and a darker edge** are one pass after the scene.
- The subject stands aside for the sheet: to the right when the sheet is beside it, up by half the sheet's height when the sheet is below.
- **Reduced motion**: the scene cuts from one moment to the next and keeps nearly still.
- **No WebGL at all**: the sky is three pools of Opal's colours in CSS, and setup works the same.

### What Opal acts out

When one of Connections' four becomes connected, Opal shows what it is for, once, and is the ball again (the owner, 2026-12-06). It is Opal itself that changes: the ball pulls apart the way drops do into a few plain shapes, in its own glass and colours, and they run back into the ball. About six seconds. No words, no maker's mark on any shape.

| Connected | Opal becomes |
|---|---|
| Cloud computers | A clock, its short hand going round twice: a whole day and night |
| A chat app | Three speech bubbles joined by lines to a laptop, drops running along the lines |
| Apps | Four app tiles (a list, a letter, a calendar, a camera) joined to a laptop, drops going both ways |
| A card | A card that pays coins into a bag, which gets a tick |

- It plays for what becomes connected while the step is up, not for what was connected already. Under an open pop-up it waits for the pop-up to shut. Two at once play one after the other.
- It plays with the owner there to see it (the owner, 2026-12-06): the page in front, and the pointer, a finger, the wheel or a key moved on it in the last six seconds. If not, as when a chat app is paired from the phone or an app is signed in to in another window, it waits and plays at the first of those (`onboarding/here.ts`). The bullet is ticked meanwhile.
- Only while the scene rests at Opal. Leaving the step sends the shape back to the ball at once.
- In a narrow view the shapes are made smaller so they stay inside it. The ball's own size never changes.
- Reduced motion and the flat fallback play nothing.
- The shapes are a flat figure facing the eye, drawn in the ball's place by distance (`genesis/acts.ts` is each moment's pieces, `shapes.ts` draws them, `glass.ts` is the glass both share). With one piece it is the ball exactly, so the swap is not seen.

## The welcome, and Opal's mark

- At the first step, with only loose stars to see, "Welcome to" stands over Opal's mark and name, large, where the scene's subject will be (the owner, 2026-12-06).
- It stays through the model step's first bullet and goes at the second, or when the step is left, and never before 2.6 seconds (the owner, 2026-12-06). "Welcome to" fades. The mark and name do not: the one mark travels to the top left and gets small, to the place and size the app keeps it (`.chrome-top`), so the owner sees where it went.
- While the welcome is up, the view behind it is darkened, soft at the edges, so it reads over whatever else is on the screen (the owner, 2026-12-07). The dark is a deep violet multiplied into the sky, never black over it, which turns the sky grey (the owner, 2026-12-07). The dark stays where the welcome stands: it fades out as the mark leaves and in as it comes back.
- Another model picked can undo the bullets. With fewer than two done the mark travels back and the welcome is up again, until the second is done again.
- Otherwise it stays at the top left for the rest of setup and fades with the sheet at Begin. Setup opened past the first step starts with it there.
- It is the app's own mark (`views/OpalBrand.tsx`) and not a shader's, on purpose: the same mark as in the room.
- Reduced motion: it cuts to its place.

## The sheet

- Opal's own sheet in its night colours: the dark tokens, the sheet surface, `.egg-button`, `.well`, the display face for the title. No colours of its own ([04-ui-library.md](04-ui-library.md)). Ink at night is white on dark, with no hue in the greys.
- It is dark because the sky is. It is the one dark screen an owner in the light theme sees, and it ends in white.
- Left of the subject, middle of the height, 440 wide. Under 820 wide it sits at the bottom, at most 64% of the height.
- Words: the step's name, the cards, the bullets, a button. Nothing explains (E16).

## Rehearsal

`?rehearse` on any copy shows setup with nothing behind it, for watching the scene move (the owner, 2026-12-06).

- The same sheet, cards and bullets over the same scene. Each bullet has a button and is done by pressing it, one at a time. This is the one place a press alone does a bullet, and no pop-up opens.
- Nothing is asked of the daemon, signed in to, fetched, heard or kept. A bullet with a voice in it moves the scene's light as a voice would.
- Back gives a step its bullets again. Begin ends it on the page that was there before.
- It is a mode and not a folder of its own: a second folder would find the same sign-ins on this Mac, so its bullets would be done already.

## Where it is

| | |
|---|---|
| `packages/shell/src/genesis/` | The scene: `mount` (the loop and the one number), `stars`, `planet`, `figure` and `surface` (the giant's shape), `body` (its skin), `giant` (its stars), `sky`, `rig`, and `glass`, `acts` and `shapes` (what Opal acts out) |
| `packages/shell/demo/genesis.html` | The scene alone, with a slider |
| `apps/web/src/onboarding/` | The sheet: `Onboarding` (the order and the scene), a file per step, `Bullet` (bullets and cards), `glyphs` (the signs), `Popup` (what a bullet's button opens), `Welcome` (the welcome and Opal's mark), `here` (whether the owner is at the page), `Rehearsal` (setup with nothing behind it) |
| `apps/daemon/src/onboarding.ts` | `GET` and `POST /api/onboarding`, and under it `/reply`, `/openai`, `/workspace`, `/finish` |
| `apps/daemon/src/runs/claude-sign-in.ts` | Asking Claude Code who is signed in |
| `apps/daemon/src/runs/codex-account.ts` | Asking Codex which ChatGPT plan is signed in |

## Not in setup

- The Decision API ([05-agent-runtime.md](05-agent-runtime.md)): Settings, Helpers, Model keys. Judges fall back to their callers' own rules until one is chosen.
- Budgets, the Claude token for cloud assistants, phone calls: Settings.

## Proven, and not

Proven 2026-12-06 in headless Chrome on the Mac's GPU, against a private daemon with a stand-in agent, the sign-in terminal and the model's answer faked: every step and bullet state, both layouts, back and forward, the flat fallback, Begin through to the room; 1,000,000 stars at 60 frames a second on WebGPU, 50 to 60 with the giant. `apps/daemon/test/onboarding.test.ts`, `packages/shell/test/genesis.test.ts`.

The rehearsal, the same day and way: every bullet of every step by its button, both voice cards, back and forward, and no call to the daemon that was not a read. The arms kept their shape over 40 seconds of turning. Connections' four bullets, their reasons and the card's rule were looked at there too.

The pop-ups, the same day, against a copy with the cloud pretended: each opens over the whole view and shuts by its cross, Escape or Cancel; the card's form at 1440 and 600 wide; the sign-in pop-up with its terminal kept from the daemon.

With no cloud, the same day: the chat and apps bullets open their pop-ups, the card says what comes first, and nothing is sent anywhere by opening them.

What Opal acts out, the same day: all four in the rehearsal at 1440 and 600 wide, on WebGPU and on WebGL2 forced, at 60 frames a second; two in a row; leaving the step; nothing with reduced motion. On the real step, with the daemon's answer changed in the browser: a chat app becoming paired plays, apps connected under a pop-up wait for it to shut, and what was there already plays nothing. With nobody at the page a chat app paired plays nothing in 9 seconds and its bullet is ticked; it plays when the pointer moves, and with no wait when the pointer was moving. `packages/shell/test/acts.test.ts`.

The welcome, the same day, in the rehearsal at 1440 and 600 wide: it stands still over the stars, stays with one bullet done, leaves at the second, and the mark comes to rest at 26, 19, 65 by 32, where the app's is; another model picked brings it back and the second bullet sends it off again; reduced motion cuts; the real setup opened at Connections has it there from the start. On the real model step, with the daemon's answers made up in the browser: all three done already leaves after 2.6 seconds, ChatGPT not signed in brings it back, signed in sends it off, and it stays off through Voice and back.

The plan and what it can do, 2026-12-07: Codex's app server named this Mac's ChatGPT plan (Pro) and Claude Code its (Max) through a private daemon; in headless Chrome at 1440 and 600 wide, with the daemon's answer changed in the browser, the summary for Claude Max, ChatGPT Go (Small limits), ChatGPT with a key and live voice, and Claude Free failing with Switch and no summary. Then the rows: Wait, Cloud ChatGPT, Voice Live and Thinking ChatGPT each saved, Made too and Live greyed without a key, none under Claude, and the bead unmoved. Then the API card: an OpenAI and an Anthropic box, a refused Anthropic key with its reason, an OpenAI key saved and Next open on it alone, and the rows following it (Cloud ChatGPT, Key for all; Made and found). `apps/daemon/test/plan-holds.test.ts`, `apps/web/test/abilities.test.ts`.

Not proven: a real Free, Go or Plus sign-in, a plan changed or signed out while a helper works (only by tests), live voice refused and the voice on this Mac taking over (only by tests), an act waiting while the page is behind another window or tab (only an idle pointer was tried), Opal acting out a cloud, chat app, app or card really connected, a real sign-in from the pop-up's terminal, a chat app or an app connected from its pop-up with a real cloud or on the shared worker, a real OpenAI key, a spoken hello to the voice on this Mac (a test tone is not speech), the cloud set up from here, a card added from here, WebGL2 on a machine without WebGPU.
