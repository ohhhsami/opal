# 23 Channels

What this file decides: how the owner talks to a hatchling from a phone, through a chat app they already have, and what happens when the Mac is asleep. Serves E8 and E16 in [00-brief.md](00-brief.md). It builds on the cloud halves and the inbox in [09-cloud-halves.md](09-cloud-halves.md). Outside facts and sources are in [14-research-notes.md](14-research-notes.md). Nothing here is built yet.

## The commitment

The owner messages a hatchling in a chat app and gets an answer, whether the Mac is awake or not. With the Mac asleep, the hatchling does what it can on its virtual computer and says plainly that the change reaches the egg when the Mac wakes. When it has, it says so.

## Where the channel lives

In the cloud worker, never on the Mac. A channel is a webhook into the worker, so it costs nothing while idle and never depends on the Mac.

| Part | Where | Job |
|---|---|---|
| Channel adapter | The worker | Checks the platform's signature, turns a platform message into Egg's own shape, and sends replies back |
| Pairing and chat state | `Hub` | The paired chat, the pairing code, which hatchling a chat is talking to, messages already seen |
| The answer | The local half when the Mac is awake, the cloud half when it is not | See "Who answers" |

A channel adds no way to change the egg. Everything still goes through the inbox and the local half, so the Mac stays the one place the egg changes.

## Who answers

The owner talks to the first hatchling, as in the room. They can name another hatchling to talk to it instead.

| Mac | Who answers | What it can do |
|---|---|---|
| Awake, Egg running | The first hatchling itself, on the Mac. The worker passes the message down the nudge socket and relays the reply | Everything, at once |
| Asleep or Egg closed | The first hatchling's cloud half | Answer from the last digest, research, browse, draft, and propose into the inbox |
| A named hatchling | That hatchling's cloud half | The same, within its scope |

- The worker treats the Mac as awake only while a nudge socket is open and the daemon takes the message within 5 seconds. Otherwise the cloud half answers.
- The first hatchling has no cloud half today ([06-hatchlings-and-stork.md](06-hatchlings-and-stork.md)). Pairing a channel provisions one. It is a cloud half like any other: it only proposes.
- Its digest is the definition, its notes, and the collections the owner allows on the pairing card. See [13-open-decisions.md](13-open-decisions.md).

## When the Mac is asleep

1. The message arrives. The cloud half wakes its machine if the work needs one. A plain question about the egg is answered from the digest without a machine.
2. It works, and writes what would change the egg as proposals in its inbox.
3. It replies with the result and one short line: the change is waiting for the Mac.
4. The Mac wakes. The local half pulls, applies or holds, and acknowledges.
5. On the acknowledgement the worker sends one message to the chat: applied, held for a choice, or returned as stale.

Rules:

- An answer from the digest carries the time of that digest when it is more than an hour old.
- The hatchling never says a change is in the egg before the acknowledgement.
- Several changes applied in one pull give one message, not one each.
- A proposal marked `ask` is still decided by the local half's risk rules. A chat reply cannot lower a risk.

## Approvals and questions in the chat

- An approval card raised by a cloud run is also sent to the chat, with buttons: once, always, deny. The answer goes to the same store the app writes to.
- A `question` proposal is sent as buttons. The answer is kept with the proposal and applied when the Mac wakes.
- Signing in, passkeys and CAPTCHAs are not done from the chat. The message says to open the hatchling's screen.

## Pairing

No command line (the rule in [09-cloud-halves.md](09-cloud-halves.md)).

1. Settings, Channels, Telegram. The owner creates a bot with Telegram's BotFather and pastes its token. The token is sealed in the vault. The worker sets the webhook, with a secret Telegram sends back on every call.
2. Egg shows a six-character code, good for 10 minutes.
3. The owner sends the code to the bot. That chat is paired.

- One paired chat per channel. Private chats only: no groups.
- Every message from any other chat is dropped, with no reply.
- Unpairing in Settings removes the webhook and the token.

## Only the owner gives instructions

- A message from the paired chat is the owner speaking, as in the room.
- A forwarded message, a file, a link or a quoted text inside it is data.
- Voice notes are transcribed and treated as typed text. Photos and files go to the hatchling's workspace.

## Which channels

| Channel | Order | How | Why |
|---|---|---|---|
| Telegram | First | Official Bot API, webhook | Free, official, no socket to hold, replies stream as they are written |
| WhatsApp | Second, only if the owner asks | Official Cloud API, webhook | Meta bars general-purpose assistants on it outside a contested exception. Ask the owner first: [13-open-decisions.md](13-open-decisions.md) |
| WhatsApp by an unofficial client | Never | | Against WhatsApp's terms, the number can be banned, and it needs a socket held open, which keeps a machine awake and billed |

Adapters are the same shape, so a later channel is a new adapter and a Settings row. The order for adding channels is in [24-channel-catalogue.md](24-channel-catalogue.md). Technology is in [16-technology-choices.md](16-technology-choices.md).

## Writing in a chat

- Short, as in bubbles ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)). No emoji.
- A page or a card is not redrawn in the chat. The hatchling sends the few values asked for, or a file from the Library.
- Long work sends one message when it starts and one when it ends. Progress is in the app.

## Privacy and cost

- Telegram bot chats are not end-to-end encrypted. Messages pass through Telegram's servers. The pairing card says so in one line.
- A chat turn is a run: its tokens count against the hatchling's budget ([21-usage.md](21-usage.md)).
- A turn answered from the digest starts no machine.

## Limits

- With the Mac asleep nothing in the egg changes, by design.
- The cloud half sees only its digest, which is as old as the last time Egg was open.
- Sites that block cloud addresses still need the Mac ([09-cloud-halves.md](09-cloud-halves.md)).
