# 23 Channels

What this file decides: how the owner talks to an assistant from a phone, through a chat app they already have, and what happens when the Mac is asleep. Serves E8 and E16 in [00-brief.md](00-brief.md). It builds on the cloud halves and the inbox in [09-cloud-halves.md](09-cloud-halves.md). Outside facts and sources are in [14-research-notes.md](14-research-notes.md). Seven channels are built: Telegram, email, Slack, Microsoft Teams, Google Chat, LINE and SMS. Telegram and LINE also take and send voice notes. What is proven and what is not: the last section.

## The commitment

The owner messages an assistant in a chat app and gets an answer, whether the Mac is awake or not. With the Mac asleep, the assistant does what it can on its virtual computer and says plainly that the change reaches the workspace when the Mac wakes. When it has, it says so.

## Where the channel lives

In the cloud worker, never on the Mac: the owner's own, or with none the shared one, where the Mac alone answers until Opal sign-in ([50-shared-reach.md](50-shared-reach.md)). A channel is a webhook into the worker, so it costs nothing while idle and never depends on the Mac.

| Part | Where | Job |
|---|---|---|
| Channel adapter | The worker | Checks the platform's signature, turns a platform message into Opal's own shape, and sends replies back |
| Pairing and chat state | `Hub` | The paired chat, the pairing code, which assistant a chat is talking to, messages already seen |
| The answer | The local half when the Mac is awake, the cloud half when it is not | See "Who answers" |

A channel adds no way to change the workspace. Everything still goes through the inbox and the local half, so the Mac stays the one place the workspace changes.

## Who answers

The owner talks to Opal, as in the room. Talking to another assistant from the chat is not built.

| Mac | Who answers | What it can do |
|---|---|---|
| Awake, Opal running | Opal itself, on the Mac. The worker passes the message down the nudge socket and relays the reply | Everything, at once |
| Asleep or Opal closed | Opal's cloud half | Answer from the last digest, research, browse, draft, and propose into the inbox |

- The worker treats the Mac as awake only while a nudge socket is open and the daemon takes the message within 5 seconds. Otherwise the cloud half answers.
- Several Macs on one cloud: a message goes to one, the Mac the owner last used Opal on while it is connected, else the one connected last. A card's answer goes back only to the Mac that sent the card. What a cloud half proposes is applied by that same one Mac ([09-cloud-halves.md](09-cloud-halves.md), The inbox), and its approvals are nudged there; any Mac still lists them (E8).
- Opal has no cloud half today ([06-hatchlings-and-bus.md](06-hatchlings-and-bus.md)). Pairing a channel provisions one. It is a cloud half like any other: it only proposes.
- Its digest is the definition, its notes, and the collections the owner allows on the pairing card. See [13-open-decisions.md](13-open-decisions.md).

## When the Mac is asleep

1. The message arrives. It becomes a run on the cloud half's machine, which wakes for it. A message that arrives during a run waits and is answered next.
2. It works, and writes what would change the workspace as proposals in its inbox.
3. The run's last words are the reply. The worker adds one line when a change is waiting for the Mac, and how many.
4. The Mac wakes. The local half pulls, applies or holds, and acknowledges.
5. On the acknowledgement the worker sends one message to the chat: applied, held for a choice, or returned as stale.

Rules:

- An answer from the digest carries the time of that digest when it is more than an hour old.
- The assistant never says a change is in the workspace before the acknowledgement.
- Several changes applied in one pull give one message, not one each.
- A proposal marked `ask` is still decided by the local half's risk rules. A chat reply cannot lower a risk.

## The main channel

One paired chat is the main channel. Cards go there, whichever channel the owner last wrote from.

- The first chat paired is the main one. The owner picks another in Settings, Chat, on the row "Main channel".
- A phone call is never the main channel: it is rung, not written to.
- When the main channel is removed, the next paired chat is.
- A reply to a message goes back on the channel the message came from.

## Approvals and questions in the chat

- Three things go to the main channel as a card: an approval a cloud run raises, a message to someone that waits for a yes ([30-reaching-others.md](30-reaching-others.md)), and a change held for a yes on the Mac while Opal runs.
- A card in the chat has the answers the same card has in Opal, in the same words. A cloud approval reads them from one list (`approvalAnswers` in the schema): Once, Always, Deny; Once, Deny for a payment or a sign-in; Done, Not done for a screen to take over. A held change: Accept, Always where Opal offers it, Decline. A world post: Post, Skip. A message: Send, Always, Deny.
- Every option has a number, the yes first. Where the platform has buttons the number is on the button: "1 Once", "2 Always", "3 Deny". Where it has none the options are lines under the card. In Opal the yes is the last button.
- The owner presses the button, or types the number, on any platform. What follows the number is a remark: "2, but keep the old label".
- The remark goes with the answer. A cloud run reads it before it goes on. A change on the Mac gets it as the owner's comment, which reaches its assistant as their next words (the same as a reply typed in Opal, [17-conversation.md](17-conversation.md)). For a message to someone, which is sent as written or not at all, it reaches the assistant as the owner's next words.
- A number answers the newest card still waiting, then the one before. A card a day old is forgotten. "20 minutes" and "2pm" are messages, not answers.
- The answer goes to the same store the app writes to. A card answered in Opal stops taking a number.
- A question is asked in plain words in the reply. The owner's answer is the next message.
- Signing in, passkeys and CAPTCHAs are not done in the chat's own words. The card has "Open screen", which sends a private link to that screen for 5 minutes ([52-private-links.md](52-private-links.md)); a card from the Mac that is better looked at has "Open in Opal", and `/link` opens Opal itself. With no link to offer (a copy's hub, a call) the card ends "Open Pip's screen in Opal." Either way it takes Done or Not done once the owner has. It has no Always, and an Always from anywhere keeps no rule ([09-cloud-halves.md](09-cloud-halves.md)).

## Pairing

No command line (the rule in [09-cloud-halves.md](09-cloud-halves.md)). The same three steps on every channel.

1. Settings, Chat, then the channel. The owner types what that platform gives them. The worker checks it with the platform and seals it in the vault. Where the platform lets it, the worker points the platform at itself. Where it does not, Settings gives the address to copy.
2. Opal shows a six-character code, good for 10 minutes.
3. The owner opens the link Opal shows, or sends the code. That chat is paired.

- One paired chat per channel. Private chats only: no groups.
- Every message from any other chat is dropped, with no reply.
- Messaging other people, and the invites that let them write back, are in [30-reaching-others.md](30-reaching-others.md). A person added there is not an owner's chat: they can write back, never instruct.
- Removing a channel in Settings forgets what was typed, and removes the webhook where the worker set it.
- Opal keeps its cloud half for as long as any channel is connected.

| Channel | The owner types | Who sets the address | The link |
|---|---|---|---|
| Telegram | Bot token, from BotFather | The worker | Opens the bot with the code |
| Email | The copy's assigned address on the shared domain, or a personal address | The host routes mail to the worker `egg-cloud` | A new mail with the code as subject |
| Slack | Bot token and signing secret | Opal's link makes the Slack app with the address in it | Opens the app's messages |
| Teams | App ID, tenant ID, client secret | The owner pastes it as the bot's endpoint | Opens the chat with the code typed |
| Google Chat | A service account's key file | The owner pastes it as the app's HTTP endpoint, audience "HTTP endpoint URL" | None: find the app by name |
| LINE | Channel ID and channel secret | The worker | Adds the account as a friend |
| SMS | Twilio account SID, auth token, and the Twilio number | The worker | A new text with the code |
| Phone call | OpenAI project ID and webhook secret, Telnyx API key and number | The owner pastes it as an OpenAI webhook. The worker sets Telnyx up | Rings the number. The code is six digits, keyed or said |

The fields are `CHANNEL_INFO` in `packages/schema/src/channels.ts`. The worker checks them and the form is drawn from them.

## Only the owner gives instructions

- A message from the paired chat is the owner speaking, as in the room.
- A forwarded message, a file, a link or a quoted text inside it is data.
- Text, and a voice note where the platform has them ("Voice notes"). Anything else gets one line saying so. Photos and files are not built.
- A forwarded voice note is someone else's words: it is heard and passed on marked as that.
- A mail counts only when Cloudflare's own check says the sender is who it claims (`dmarc=pass`). A mail from a machine is never answered.

## Which channels

| Channel | State | How | To know |
|---|---|---|---|
| Telegram | Built | Bot API, webhook | Free |
| Email | Built | Cloudflare Email Service into the worker, replies by its mail binding | Needs a domain on Cloudflare. Slow for chat |
| Slack | Built | Events API over HTTP | Needs a workspace the owner can add an app to |
| Microsoft Teams | Built | Bot connector protocol over HTTPS | Work or school tenant. The app must be installed for the owner |
| Google Chat | Built | Chat app with an HTTP endpoint | Workspace account. Both event shapes are read |
| LINE | Built | Messaging API, webhook | A reply within a minute is free. Later ones count against the account's monthly messages |
| SMS | Built | Twilio, webhook | Paid per 160 characters. A trial account cannot carry a conversation |
| Phone call | Built, not run | A Telnyx number, SIP into GPT-Live, OpenAI's webhook | A real call, spoken. Its own file: [40-calls.md](40-calls.md) |
| WhatsApp | Only if the owner asks | Official Cloud API, webhook | Meta bars general-purpose assistants on it outside a contested exception: [13-open-decisions.md](13-open-decisions.md) |
| WhatsApp by an unofficial client | Never | | Against WhatsApp's terms, the number can be banned, and it needs a socket held open |

Every adapter has one shape (`apps/cloud/src/channels/adapter.ts`), so a later channel is a new adapter, a row in `CHANNEL_INFO` and nothing else. The order for adding channels is in [24-channel-catalogue.md](24-channel-catalogue.md). Technology is in [16-technology-choices.md](16-technology-choices.md).

## Writing in a chat

- Short, as in bubbles ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)). No emoji.
- A page or a card is not redrawn in the chat. The assistant sends the few values asked for, or a file from the Library.
- Long work sends one message when it starts and one when it ends. Progress is in the app.
- On the Mac the exchange is in the thread as bubbles, each marked with the channel it came in or went out by (`Bubble.channel`). Links in any bubble open.

## Voice notes

The owner sends a voice note or types, as they like. The reply comes back the way they last wrote: a voice note for a voice note, words for words.

| Channel | In | Out |
|---|---|---|
| Telegram | A voice message, fetched with `getFile` | `sendVoice`, MP3, the words as its caption |
| LINE | An audio message, fetched from LINE | An audio message at an address under the worker, kept 10 minutes, then the words |
| The others | Not built: Slack's clips need file scopes, and Teams, Google Chat, SMS and mail have no voice notes | |

- Heard and said in the worker, by Workers AI on the worker host's Cloudflare account. No key and nothing to set up ([16-technology-choices.md](16-technology-choices.md)).
- What was heard is the message, for whichever side answers. The assistant is told it was heard, and that its answer is read aloud.
- Said only when it is a reply to a voice note, up to 900 characters, in English or Spanish. Longer, in another language, or when sending fails: the words.
- Cards, lines an assistant sends unasked, and the line after an acknowledgement are always words.
- A voice note of up to 5 minutes and 8 MB. Past that, or with nothing made out, one line says so.
- A number said aloud answers a card only when it is heard as a digit. Buttons and typing are the sure way.
- The voice is not the assistant's own from the room, and has none of its tone ([39-voice-tone.md](39-voice-tone.md)): that pass runs in the page.
- A person who is not the owner is still text only ([30-reaching-others.md](30-reaching-others.md)).

## Privacy and cost

- No channel here is end-to-end encrypted to Opal. Messages pass through the platform's servers.
- A chat turn is a run: its tokens count against the assistant's budget ([21-usage.md](21-usage.md)).
- A voice note's sound goes to Workers AI, and the reply's words to Deepgram's model there. Cloudflare bills them to the worker host's account: about $0.0005 a minute heard and $0.03 a thousand characters said. They are not in Opal's ledger.
- Every turn the cloud half answers starts its machine. Answering a plain question with no machine would need a model key: the Claude subscription token is for Claude Code alone ([28-cloud-sign-in.md](28-cloud-sign-in.md)). Not built.

## Limits

- With the Mac asleep nothing in the workspace changes, by design.
- The cloud half sees only its digest, which is as old as the last time Opal was open.
- Sites that block cloud addresses still need the Mac ([09-cloud-halves.md](09-cloud-halves.md)).

## As built

2026-11-26. The contract is the `channel*` routes in `packages/schema/src/cloud.ts` and the fields in `channels.ts` beside it.

- Worker: `apps/cloud/src/channels/`. `adapter.ts` is the shape. One file per platform, each Opal's own code over plain HTTPS calls: no SDK. `phone.ts` is pairing, who answers and approvals, shared by all and held by `Hub`. `sign.ts` is the keyed hashes and signed tokens platforms use. `run/chat.ts` is the cloud half's turn.
- How each call is known to be the platform's: Telegram sends back a secret header. Slack and LINE sign the body with the app's secret. Twilio signs the address and the fields. Teams and Google send a token signed with keys they publish, for this app or this address. Anything else gets a 404.
- Slack checks the address before Opal has the signing secret. That one call is answered unsigned: the answer is the caller's own word back.
- A mail does not come to the channel's address. It reaches the worker's `email` handler, and the reply leaves by the `EMAIL` binding in `wrangler.jsonc`, in the same thread. The parser is `postal-mime`.
- What the owner typed is sealed with the vault key as one value, like a model key. A row made when Telegram was the only channel still opens.
- A call already seen is dropped: `chat_seen` in the Hub, kept a day.
- A message waits up to 5 seconds for the local half. The Hub's alarm hands it to the cloud half after that. One side gets it, never both. Each Mac names itself on the nudge socket (`x-egg-mac`, the UUID it keeps as `phone:claimant`) and sends `here` at most once a minute while the owner types or talks to Opal; the Hub keeps the last (`chat:mac`) and `channels/macs.ts` picks the one socket a chat, inbox or approval nudge goes to, and `macMayTake` says whether a Mac's pull takes new inbox items. Other nudges still go to every Mac.
- Daemon: `apps/daemon/src/cloud/phone.ts` keeps the nudge socket open while Opal runs, and takes any channel. An inbox nudge is pulled at once, for every cloud half, by the Mac in use. Opening the socket pulls everything: that is the wake.
- Opal's cloud half is the same assistant file with `runs: "cloud+local"`, the internet, and read and write limited to the ticked collections. The local file is unchanged.
- Settings, Connected, Chat: a chip for each channel, its form, the code and link, the main channel, the collections it may see, Remove.
- The main channel is one value in the Hub (`main`), set by `channelMain`. With none picked, or the picked one gone, it is the first paired chat.
- A card is `channels/cards.ts`: its numbers, and reading a typed number and its remark. The cards waiting on a channel are a short list on its row, the newest last.
- A change held on the Mac: `apps/daemon/src/cloud/chat-asks.ts` sends it with `channelAsk` and takes it back with `channelAskDrop` when it is answered in Opal. The answer waits in the Hub (`chat_answers`), a nudge says it is there, and `channelAnswers` gives it once, to the Mac named on the card (`mac`). One that cannot go in is said back in the chat.
- A remark on a cloud approval is kept on the card. `egg-approve` prints it under its answer, so the machine's files changed and every machine builds itself again once.
- A chat run may send up to four lines before its reply, with `$EGG_API/say`. Nothing was added to the machine's image, so no machine rebuilds.
- Replies are plain text, sent whole. Streaming a reply as it is written is not built.
- Every incoming message keeps its own channel, conversation reference and reply mode. Each queued turn has a request ID. The hub records that ID and the send operation before calling the platform. An ambiguous send stays unknown (E7, E9).
- Voice notes, 2026-12-04: `hear` and `speak` on the adapter shape, `channels/speech.ts` (the `AI` binding, and an MP3's length by its frames, which LINE asks for). The Hub keeps the language last spoken on the channel's row (`voice`, empty once the owner types), and `channelSay` takes `reply`. A note on its way to LINE is `chat_notes`, served without a bearer at `/channel/line/voice/<name>.mp3`.

Proven:
- By tests, 2026-12-09: which Mac a message goes to, an answer taken only by the Mac that asked, and an inbox item applied by one Mac (`apps/cloud/test/macs.test.ts`, `channels.test.ts`, `inbox.test.ts`, `apps/daemon/test/chat-asks.test.ts`, `cloud-delivery.test.ts`). Not yet on two real Macs.
- By tests, 2026-12-06: the answers Opal's card and the chat's card share, a payment card with no Always, a screen to take over asked with Done and Not done, and no rule kept for one (`packages/schema/test/take-over.test.ts`, `apps/cloud/test/channels.test.ts`, `approvals.test.ts`). A private link asked from a card, and `/link` (`link-cards.test.ts`; the rest in [52-private-links.md](52-private-links.md)).
- By tests, 2026-12-03: the main channel (first paired, picked, removed), numbered cards, a typed number with a remark on a platform with buttons, two cards waiting, a card a day old, and what the Mac asks and takes back (`apps/cloud/test/channels.test.ts`, `apps/daemon/test/chat-asks.test.ts`).
- By tests: for every channel, the signature or token check, what a message and a pressed button look like, pairing, the reply call, and approvals by button or by number (`apps/cloud/test/channel-adapters.test.ts`). Twilio's signing matches the worked example on Twilio's own page. For Telegram also local or cloud by the 5 second rule, the waiting line, the message after an acknowledgement and the queue (`channels.test.ts`, `chat.test.ts`). The daemon's take, reply and several channels (`apps/daemon/test/phone.test.ts`).
- In the app in the Browser pane, against a stand-in cloud running the worker's real channel code: the seven chips, each form, a refused token, connecting Slack, the code and link, light and dark.
- The worker bundles with the mail binding (`wrangler deploy --dry-run`).
- On the owner's deployed worker, 2026-11-26, with all seven and the `EMAIL` binding: the deploy goes through, the seven are listed, a call with no bearer is refused, an unsigned call to each channel's address gets a 404, Slack's address check is answered, wrong fields are refused, and pairing with nothing connected is refused. Before the six were added, the nudge socket opened through Cloudflare and answered a ping.
- By tests, 2026-12-04 (`apps/cloud/test/voice.test.ts`, `apps/daemon/test/phone.test.ts`): a voice note read, fetched, heard and passed on, on Telegram and LINE; the reply as a voice note and the next typed one as words; words when it is long, unasked, a card, in a language with no voice, or refused by the platform; too long, not heard, forwarded, from another chat; the address LINE fetches and its ten minutes; what Workers AI is asked.

Not proven:
- Voice notes against Workers AI or a platform: that Whisper there reads Telegram's Ogg Opus and LINE's M4A, that Aura answers with MP3, and that both platforms show it as a voice note. The worker must be deployed again for the `AI` binding.
- Anything against a real platform, on any of the seven: connecting, pairing, a message in and a reply out. The owner makes each account.
- A mail in or out: Email Routing and Email Sending on the owner's domain are not set up.
- Teams with a bot registered in the Developer Portal alone: one report says its replies are refused. An Azure Bot registration is the documented path.
- A real cloud run answering a message, and the wake message after it.
- A cloud run reading a remark: `egg-approve` in a real machine has not printed one.
