# 13 Open decisions

What this file is: decisions the owner has not made. Each has a default. A builder proceeds on the default and does not stop to ask, unless the row says to ask first. When a decision is made, move it into the plan file that owns it and delete the row.

## Already decided by the owner

| Decision | Choice | Recorded in |
|---|---|---|
| Voice engine | OpenAI GPT-Live. The owner named it and wants the latest technology | [07-stage-voice-canvas.md](07-stage-voice-canvas.md) |
| Voice with nothing hosted | An alternative to GPT-Live, picked in settings: open models on this computer that listen, and speak with Kokoro | [25-local-ears.md](25-local-ears.md) |
| Phone calls | Telnyx for the number, direct SIP into GPT-Live, a Singapore number. The owner decided on 2026-12-03 | [40-calls.md](40-calls.md) |
| Virtual computers | Each helper can keep files, run commands, install software and browse the web | [09-cloud-halves.md](09-cloud-halves.md) |
| Budgets | Off by default: nothing is stopped or refused for cost. A switch in Settings turns each hatchling's budget on. The owner decided on 2026-11-27 | [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) |
| Who hosts the cloud halves | The owner's own Cloudflare account, for now | [09-cloud-halves.md](09-cloud-halves.md) |
| Git | Automatic and invisible | [11-git-and-history.md](11-git-and-history.md) |
| Technology in general | The newest good option, checked online | [16-technology-choices.md](16-technology-choices.md) |
| 3D path | HTML-in-Canvas is the primary path. It was proven in Chrome 158 on 2026-11-24. CSS 3D, then flat, are the fallbacks | [15-spatial-shell.md](15-spatial-shell.md) |
| Where a hatchling is taught | Only on its own computer in the cloud. Not in a browser on this Mac | [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md) |
| UI format | A2UI 1.0 with Egg's catalogue, rendered by Egg's own renderer | [03-pages-and-views.md](03-pages-and-views.md) |
| When to make HTML | Only for what people other than the owner visit or act on. What changes on a website is Egg records with an Egg page to change them: the key things, or the content itself when that keeps changing. The owner asked on 2026-12-03 | [04-ui-library.md](04-ui-library.md) |
| Publishing | Websites and documents go online on an Egg account, public or private, some used together. The owner asked on 2026-11-30, and for sign-in to be secure | [34-publishing.md](34-publishing.md) |
| Events in apps as triggers | Composio as the first source, behind Egg's own small contract so another can be added. Chosen over Nango and Pipedream Connect as the least to build, and free at this scale. The owner decided on 2026-12-03 | [41-app-events.md](41-app-events.md) |
| Hatchling CLI | Available with the local user's normal computer permissions, through Claude Bash or the ACP terminal | [05-agent-runtime.md](05-agent-runtime.md), owner decided 2026-11-27 |

## Still open

| # | Decision | Default | Why this default | Needed by |
|---|---|---|---|---|
| 1 | Language | TypeScript end to end | One schema package shared by the daemon, the app and the cloud half | Phase 0 |
| 2 | GPT-Live delegation mode | Responses delegation, with Egg's page tools as the drawer's function tools | Least to build. Client delegation gives more control and lets the drawer run on any provider. The engine in `packages/voice` handles both. The voice spike measures both against the latency targets in file 07 | Phase 0 spike |
| 4 | Where eggs live | `~/Eggs/<name>/` | Separate from Egg's own code | Phase 1 |
| 5 | One egg or several | The folder layout allows several. The interface shows one | E2 describes a single egg. Nothing in the design prevents more | Phase 1 |
| 7 | Growth stage names | Spark, Orb, Pair, Orbit, Network. The owner chose orbs on 2026-12-03. The stored ids stay `egg`, `hatched`, `fledgling`, `flying`, `soaring` | They match the glyph, an orb growing. Names live in `STAGE_NAMES` only | Phase 3 |
| 8 | Hatchling names | Chief is unnamed until the user names it. Others get a short generated name | Naming is a small moment of ownership | Phase 3 |
| 9 | One computer per hatchling, or one shared | One each | Isolation, and sleeping machines cost nothing. | Phase 4 |
| 10 | Sign-in for others | Not needed while the owner is the only user | Using a personal Claude subscription inside a distributed product needs Anthropic's approval, or each user's own API key. **Ask the owner before distributing Egg** | Before distribution |
| 11 | Remote backup of the definition | Off. Optional private remote | The definition can reveal what the user tracks | Phase 6 |
| 13 | Chat channels | Telegram first, then email, Slack, Teams, Google Chat, LINE and SMS. The owner asked for many on 2026-11-26 | Each is an official webhook into the worker. See [23-channels.md](23-channels.md) | Phase 7 |
| 14 | WhatsApp | Not built. Official Cloud API only, never an unofficial client | Meta bars general-purpose assistants on its platform, and whether a bot for its owner alone is allowed is not known. **Ask the owner before building it** | Phase 7 |
| 15 | Who answers on the phone | Chief: itself when the Mac is awake, a cloud half of it when not | One voice, as in the room. The other choice is to pick a hatchling per chat | Phase 7 |
| 40 | A code keyed at the start of every call | Not built. The paired number is let in on its caller number alone | A caller's number can be faked by someone who knows both numbers, and Singapore has nothing to check it against. A code each time is safer and slower. See [40-calls.md](40-calls.md) | Before a call may do more than a chat |
| 41 | Hours when a hatchling may ring the owner | Any hour, three rings a day across all hatchlings | The owner has not named quiet hours | Phase 7 |
| 42 | The voice model on a call | `gpt-live-1`, one setting on the worker (`EGG_CALL_MODEL`) | It is the one Telnyx's guide names. `gpt-live-1.1` is not confirmed over SIP | The first real call |
| 16 | What Chief's cloud half may see | The definition, its notes, and the collections the owner ticks on the pairing card. None ticked to start | Chief sees the whole egg locally. Sending all of it to the cloud is the owner's call | Phase 7 |
| 17 | Who decides what a turn does to work in flight | The hatchling: a judge picks steer (and which work), beside, pause or stop, and a few words decide without one. The owner asked for it to be a decision on 2026-11-26, and on 2026-11-30 for steering or splitting to be decided by the decision model, seamlessly | The other choice is a card asking the owner each time, which E16 argues against. See [26-several-at-once.md](26-several-at-once.md) | Built |
| 18 | Whether a helper keeps the floor when its conversation is shut | It keeps it, so it can talk and show things while you look at the app | Before, shutting the conversation went back to Chief | Built |
| 19 | Messaging other people | Only contacts the owner added. Every message waits for a card unless that contact has Always. Sent from the hatchling's own bot, address or number. See [30-reaching-others.md](30-reaching-others.md) | The owner sees every word before it leaves. A hatchling cannot widen who it reaches | Built |
| 20 | Sending as the owner | Not built. The hatchling never writes from the owner's own mail, phone or chat accounts | A message in the owner's name is the owner speaking to people who cannot tell. **Ask the owner before building it** | Not planned |
| 21 | Which network a copy publishes to | The owner's own worker, so the public list holds only what was published there | One shared network for every Egg user needs someone to run it, and is distribution: row 10 applies. A copy names its network by address, so the move is a setting | Before distribution |
| 22 | What private means | Not in the list; opens for whoever has the address (16 random characters) | The owner asked for an address to share. The other choice is only named accounts, which needs every reader to sign in | Built |
| 23 | How an account signs in | Passkeys only | Nothing to steal or phish, no mail service to set up. A lost device with no synced passkey loses the account: a second way in (mail code, a second passkey) is not built | Before distribution |
| 24 | Which Composio project a worker uses | One project per worker: connecting replaces the project's one delivery address | A project has only one address. Two copies of Egg on one project would take it from each other | Built |
| 25 | Apps that need the owner's own registration with the provider | Not listed. Only apps Composio signs the owner in to with its own registration | Nothing for the owner to set up at each provider (E15). The other choice is a form per app for a client id and secret | Built |
| 26 | What a hatchling may do in an app the owner signed in to | Any action Composio has for it. A card before the first read in a run, and before every action that changes something. See [43-app-actions.md](43-app-actions.md) | The owner asked for as much of Composio as can connect, on 2026-12-04. Reading mail is the owner's private data, so it is asked for too | Built |
| 27 | How a hatchling pays | A prepaid or virtual card the owner tops up, sealed in the worker, typed into a checkout by the worker after a card the owner answers Once. Never Always. See [44-wallet.md](44-wallet.md) | The owner asked for a wallet to top up on 2026-12-04. Agent payment schemes reach only shops that accept them | Built |
