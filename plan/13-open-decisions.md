# 13 Open decisions

What this file is: decisions the owner has not made. Each has a default. A builder proceeds on the default and does not stop to ask, unless the row says to ask first. When a decision is made, move it into the plan file that owns it and delete the row.

## Already decided by the owner

| Decision | Choice | Recorded in |
|---|---|---|
| Voice engine | OpenAI GPT-Live. The owner named it and wants the latest technology | [07-stage-voice-canvas.md](07-stage-voice-canvas.md) |
| Voice with nothing hosted | An alternative to GPT-Live, picked in settings: open models on this computer that listen, and speak with Kokoro | [25-local-ears.md](25-local-ears.md) |
| Phone calls | Telnyx for the number, direct SIP into GPT-Live, a Singapore number. The owner decided on 2026-12-03 | [40-calls.md](40-calls.md) |
| Virtual computers | Each helper can keep files, run commands, install software and browse the web | [09-cloud-halves.md](09-cloud-halves.md) |
| Budgets | Off by default: nothing is stopped or refused for cost. A switch in Settings turns each assistant's budget on. The owner decided on 2026-11-27 | [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) |
| Who hosts the cloud halves | Each person's own Cloudflare account, and only if they want cloud computers: what their helpers do there is theirs. The owner decided on 2026-12-06 | [09-cloud-halves.md](09-cloud-halves.md) |
| Which network a copy is on | The shared one, by default: Everyone, publishing and accounts need no Cloudflare of one's own. The owner decided on 2026-12-06. Handing Opal to other people is still row 10's question | [34-publishing.md](34-publishing.md) |
| Where chat apps and apps live | The shared worker when configured, each copy's kept apart. The card, saved logins and cloud computers stay on one's own Cloudflare. The owner decided on 2026-12-06. Chosen with it: with the Mac asleep a shared copy only says so, it has no mail, calls, voice notes or routines from app events, and moving to one's own cloud wipes it | [50-shared-reach.md](50-shared-reach.md) |
| Git | Automatic and invisible | [11-git-and-history.md](11-git-and-history.md) |
| Technology in general | The newest good option, checked online | [16-technology-choices.md](16-technology-choices.md) |
| 3D path | HTML-in-Canvas is the primary path. It was proven in Chrome 158 on 2026-11-24. CSS 3D, then flat, are the fallbacks | [15-spatial-shell.md](15-spatial-shell.md) |
| Where an assistant is taught | Only on its own computer in the cloud. Not in a browser on this Mac | [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) |
| UI format | A2UI 1.0 with Opal's catalogue, rendered by Opal's own renderer | [03-pages-and-views.md](03-pages-and-views.md) |
| When to make HTML | Only for what people other than the owner visit or act on. What changes on a website is Opal records with an Opal page to change them: the key things, or the content itself when that keeps changing. The owner asked on 2026-12-03 | [04-ui-library.md](04-ui-library.md) |
| Publishing | Websites and documents go online on an Opal account, public or private, some used together. The owner asked on 2026-11-30, and for sign-in to be secure | [34-publishing.md](34-publishing.md) |
| Events in apps as triggers | Composio as the first source, behind Opal's own small contract so another can be added. Chosen over Nango and Pipedream Connect as the least to build, and free at this scale. The owner decided on 2026-12-03 | [41-app-events.md](41-app-events.md) |
| Assistant CLI | Available with the local user's normal computer permissions, through Claude Bash or the ACP terminal | [05-agent-runtime.md](05-agent-runtime.md), owner decided 2026-11-27 |

## Still open

| # | Decision | Default | Why this default | Needed by |
|---|---|---|---|---|
| 1 | Language | TypeScript end to end | One schema package shared by the daemon, the app and the cloud half | Phase 0 |
| 2 | GPT-Live delegation mode | Responses delegation, with Opal's page tools as the drawer's function tools | Least to build. Client delegation gives more control and lets the drawer run on any provider. The engine in `packages/voice` handles both. The voice spike measures both against the latency targets in file 07 | Phase 0 spike |
| 4 | Where workspaces live | `~/Eggs/<name>/` | Separate from Opal's own code | Phase 1 |
| 5 | One workspace or several | The folder layout allows several. The interface shows one | E2 describes a single workspace. Nothing in the design prevents more | Phase 1 |
| 7 | Growth stage names | Spark, Orb, Pair, Orbit, Network. The owner chose orbs on 2026-12-03. The stored ids stay `egg`, `hatched`, `fledgling`, `flying`, `soaring` | They match the glyph, an orb growing. Names live in `STAGE_NAMES` only | Phase 3 |
| 8 | Assistant names | Opal is the name of the main assistant. The owner may also give it a personal name. Opal compares three names derived from the helper's topic. See [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) | The owner chose topic-based names on 2026-12-04 (E7, E9, E16) | Built |
| 9 | One computer per assistant, or one shared | One each | Isolation, and sleeping machines cost nothing. | Phase 4 |
| 10 | Sign-in for others | Not needed while the owner is the only user | Using a personal Claude subscription inside a distributed product needs Anthropic's approval, or each user's own API key. **Ask the owner before distributing Opal** | Before distribution |
| 11 | Remote backup of the definition | Off. Optional private remote | The definition can reveal what the user tracks | Phase 6 |
| 13 | Chat channels | Telegram first, then email, Slack, Teams, Google Chat, LINE and SMS. The owner asked for many on 2026-11-26 | Each is an official webhook into the worker. See [23-channels.md](23-channels.md) | Phase 7 |
| 14 | WhatsApp | Not built. Official Cloud API only, never an unofficial client | Meta bars general-purpose assistants on its platform, and whether a bot for its owner alone is allowed is not known. **Ask the owner before building it** | Phase 7 |
| 15 | Who answers on the phone | Opal: itself when the Mac is awake, a cloud half of it when not | One voice, as in the room. The other choice is to pick an assistant per chat | Phase 7 |
| 40 | A code keyed at the start of every call | Not built. The paired number is let in on its caller number alone | A caller's number can be faked by someone who knows both numbers, and Singapore has nothing to check it against. A code each time is safer and slower. See [40-calls.md](40-calls.md) | Before a call may do more than a chat |
| 41 | Hours when an assistant may ring the owner | Any hour, three rings a day across all assistants | The owner has not named quiet hours | Phase 7 |
| 42 | The voice model on a call | `gpt-live-1`, one setting on the worker (`EGG_CALL_MODEL`) | It is the one Telnyx's guide names. `gpt-live-1.1` is not confirmed over SIP | The first real call |
| 16 | What Opal's cloud half may see | The definition, its notes, and the collections the owner ticks on the pairing card. None ticked to start | Opal sees the whole workspace locally. Sending all of it to the cloud is the owner's call | Phase 7 |
| 17 | Who decides what a turn does to work in flight | The assistant: a judge picks steer (and which work), beside, pause or stop, and a few words decide without one. The owner asked for it to be a decision on 2026-11-26, and on 2026-11-30 for steering or splitting to be decided by the decision model, seamlessly | The other choice is a card asking the owner each time, which E16 argues against. See [26-several-at-once.md](26-several-at-once.md) | Built |
| 18 | Whether a helper keeps the floor when its conversation is shut | It keeps it, so it can talk and show things while you look at the app | Before, shutting the conversation went back to Opal | Built |
| 19 | Messaging other people | Only contacts the owner added. Every message waits for a card unless that contact has Always. Sent from the assistant's own bot, address or number. See [30-reaching-others.md](30-reaching-others.md) | The owner sees every word before it leaves. An assistant cannot widen who it reaches | Built |
| 20 | Sending as the owner | Not built. The assistant never writes from the owner's own mail, phone or chat accounts | A message in the owner's name is the owner speaking to people who cannot tell. **Ask the owner before building it** | Not planned |
| 22 | What private means | Off the list and open by address (16 random characters) by default. A private world can also require owner approval ([36](36-own-worlds.md)) | The owner asked for an address to share. The other choice is only named accounts, which needs every reader to sign in | Built |
| 23 | How an account signs in | Passkeys only | Nothing to steal or phish, no mail service to set up. A lost device with no synced passkey loses the account: a second way in (mail code, a second passkey) is not built | Before distribution |
| 24 | Which Composio project a worker uses | One project per worker: connecting replaces the project's one delivery address | A project has only one address. Two copies of Opal on one project would take it from each other | Built |
| 25 | Apps that need the owner's own registration with the provider | Not listed. Only apps Composio signs the owner in to with its own registration | Nothing for the owner to set up at each provider (E15). The other choice is a form per app for a client id and secret | Built |
| 26 | What an assistant may do in an app the owner signed in to | Any action Composio has for it. A card before the first read in a run, and before every action that changes something. See [43-app-actions.md](43-app-actions.md) | The owner asked for as much of Composio as can connect, on 2026-12-04. Reading mail is the owner's private data, so it is asked for too | Built |
| 27 | How an assistant pays | A prepaid or virtual card the owner tops up, sealed in the worker, typed into a checkout by the worker after a card the owner answers Once. Never Always. See [44-wallet.md](44-wallet.md) | The owner asked for a wallet to top up on 2026-12-04. Agent payment schemes reach only shops that accept them | Built |
| 28 | What the first workspace is called | Home, made unasked during setup. See [48-onboarding.md](48-onboarding.md) | The owner's four steps have no step for it, and there is only one. It can be renamed after | Built |
| 29 | Which voice setup offers first | On this Mac when no OpenAI key is saved, GPT-Live when one is | Nothing to pay and nothing to paste before the first hello (E15). The owner named GPT-Live as the voice engine, so it stays one press away | Built |
| 30 | The Decision API at setup | Not asked. Settings, Helpers, Model keys | Not one of the owner's four steps, and judges fall back to their callers' rules without it | Built |
| 43 | What someone simulated answers on the plain web | A face, no words. Words only inside Opal, on the owner's own model at the lowest tier. See [51-personality.md](51-personality.md) | Nobody's model is there on the web, and a shared one would be Opal's to pay for and to keep from abuse | Built |
| 44 | Whether a helper's personality shows in its work | Only in how it talks and writes to the owner. Pages, records, messages to others and world posts stay plain | A sulky or baiting helper is company, not a worse worker. The other choice is letting it colour everything | Built |
| 45 | What rewriting a helper's words keeps | The name and the voice of the personality it had. Choosing another personality, or Reset, drops the words. See [51-personality.md](51-personality.md) | The words are an edit of the one it has, not a new one to name. The other choice is a separate named personality per helper | Built |
| 46 | Whether a body can come with a habit | No. The twelve habits are only chosen | A habit is something the owner picks for the fun of it; a body's own stays a temperament that fits how it looks | Built |
| 47 | How many private links live at once | One. A new one ends the one before. See [52-private-links.md](52-private-links.md) | One owner looks at one thing; fewer open doors to keep track of (E8). The other choice is one per card | Built |
| 48 | What of Opal a private link never shows | The wallet, saved logins, model keys, settings, setup, the account, a shell and the terminal | A link is for looking at and answering a card. What holds money or secrets stays on the Mac's own screen (E8) | Built |
| 49 | Instancing Everyone when it fills | Not built. Everyone is one object (`public`) of at most 400; the 401st is turned away. Stay single until a real world nears 400, then instance over the shared layout. See [35-world.md](35-world.md) | A Durable Object is one machine, so the fix is more rooms, not a higher count. For personal and early use one room is the whole need | When a real world nears 400 |
