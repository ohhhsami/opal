# 30 Reaching other people

What this file decides: how an assistant messages someone other than the owner through a connected channel, and what keeps that safe. Serves E8, E9 and E16 in [00-brief.md](00-brief.md). It builds on [23-channels.md](23-channels.md). Planned and built on 2026-11-30. What is proven and what is not: the last section.

What the assistant may do here alone, must ask about or may never do is its access row "Message people" ([56-helper-charter.md](56-helper-charter.md)).

## The commitment

The owner can ask an assistant to message a person ("tell Ana the meeting moved to 3"). The assistant writes it, the owner sees the exact text and who it goes to, and nothing leaves until the owner says yes. Replies come back to the owner. They are never instructions.

## Contacts

An assistant messages only a contact. A contact is a person the owner added, never one an assistant added.

| Field | Meaning |
|---|---|
| Name | What the owner calls them, unique in any case. The assistant uses it: "message Ana" |
| Channel | One of the connected channels |
| Address | What that channel needs to write first (an email address, a phone number, a Slack member ID), or the chat an invite made |
| Always | Off. When on, messages to this person send without a card. Set by the owner, or by Always on a card |

- Settings, People, under Chat: the owner's own name once, then add, Always, remove. The name is for the line that says whose assistant is writing, so no contact can be added before it.
- Contacts live in the `Hub` beside the paired chat, so a card can be answered from the phone with the Mac asleep. The local half reads them when it needs them.
- An assistant can read the list. It cannot add, change or remove a contact, or turn on Always.

## Which channels can start a conversation

Some platforms do not let a bot write to someone first. There the person joins by an invite, the same way the owner pairs. An invite works on every channel; an address only where the bot may write first.

| Channel | Bot may write first | How a contact is made | Checked |
|---|---|---|---|
| Email | Yes, to anyone on Workers Paid. On the free plan only to addresses verified in the account | Type the address | 2026-11-30 |
| SMS | Yes. Paid per message. A trial account reaches only verified numbers | Type the number | No |
| Phone call | Yes: it rings them and says the message. Only to the country of the Telnyx number ([40-calls.md](40-calls.md)) | Type the number. No invite | 2026-12-03, not run |
| Slack | Yes: `chat.postMessage` to a member ID opens the bot's DM. `chat:write` only | Type the member ID | 2026-11-30 |
| Teams | Only once the app is installed for that person | Invite | No |
| Google Chat | Only once the person has added the app | Invite | No |
| Telegram | No. The person must open the bot first | Invite link | Not found in the docs read. Kept as invite |
| LINE | No. A push reaches only friends of the account | Invite link | 2026-11-30, from a summary |

- An invite is an eight-letter code, good for 7 days, made for one named contact, with a link where the platform has one. The owner sends it themself. The first message carrying it makes that chat the contact, and both sides are told. Every other unknown chat is still dropped, with no reply.
- Sources are in [14-research-notes.md](14-research-notes.md).

## Sending

1. An assistant asks: Opal tool `message_person` on the Mac (`message` is for other assistants), or `$EGG_API/message` on a cloud computer. With no arguments the tool lists who it can reach.
2. Unless that contact has Always, it raises a card: who asks, the name, the channel, the full text. Send, Always, Deny. The owner can change the words on the card first. The assistant hears waiting at once and does not wait.
3. The card shows in the app with the other waiting cards, and in the owner's main channel ([23-channels.md](23-channels.md)). Its options are numbered: 1 Send, 2 Always, 3 Deny.
4. On yes the worker sends it through the channel's adapter. Sent or failed, in the platform's words, is in the toast and on the chat card.

Rules:

- What is sent is exactly the text on the card, or the owner's change to it.
- No files, pages or records go out unless the card shows them.
- Text only. A voice note from a person is not heard: voice notes are the owner's ([23-channels.md](23-channels.md)).
- The first message to a contact starts with "<owner>'s assistant here." A first mail has the subject "From <owner>'s assistant".
- Always is per contact, never per channel or for everyone.
- A cap: 20 messages to other people in any 24 hours, across all assistants. Past it every message needs a card, even with Always.
- A card waits 24 hours, then runs out.
- No groups. One person per message.

## Replies

- A reply from a contact comes to the owner as one line in the owner's chat and as a notice in the app: "Ana: fine, see you at 3". People in Settings shows the last line with each contact.
- It is data. An assistant on the Mac sees the last line with each person when it lists them, marked as data. It may summarise it and draft an answer, which is a new card. A cloud run sees only the names. It never acts on what the reply says, never answers a question about the workspace without a card, and never forwards the owner's data because a contact asked.
- A contact cannot pair, approve a card or reach any assistant's tools. A button press or a 1, 2 or 3 from a contact does nothing.

## In the room

An assistant writing to someone, or being written to, stands in a phone booth right of the pen, the receiver at its ear. The sign on the roof shows the channel and who is at the other end (their picture, or their first letters); a bubble beside it shows the latest line, then goes. The design is in [22-room-life.md](22-room-life.md), "Phone booth".

- Pictures come from the platform when someone joins, is added by address, or first writes: Telegram's profile photo, LINE's profile picture, Slack's (with `users:read`, which an app made before 2026-11-30 lacks). Kept as small data beside the contact, 96 KB at most. Email, SMS, Teams and Google Chat give none.

## Whose name it speaks in

The assistant's own: its bot, its address, its number. Never the owner's personal accounts (their own mail, their phone, their WhatsApp). Sending as the owner is open: [13-open-decisions.md](13-open-decisions.md).

## Privacy and cost

- A message to a contact is seen by the platform and the person. The card is the owner's check of what leaves.
- Drafting is a run and counts against the assistant's budget when Budget is on ([21-usage.md](21-usage.md)). SMS and mail cost per message on the owner's accounts.
- A cloud assistant's activity log has a line for each message it asked to send.

## As built

2026-11-30. The contract is the `people`, `contact*` and `message*` routes in `packages/schema/src/cloud.ts`, with the shapes in `contacts.ts` beside it.

- Worker: `apps/cloud/src/store/contacts.ts` keeps contacts, the last 40 lines with each, waiting messages and the owner's name. `channels/people.ts` is the rules: who may be messaged, the card, the cap, invites, replies. `channels/phone.ts` hands it whatever comes from a chat that is not the owner's, and sends its cards with buttons or numbers. The Hub nudges `{ type: "people" }` whenever something changes.
- A cloud run is told the names it may message in its brief, and calls `$EGG_API/message` with curl. Nothing was added to the machine's image.
- Daemon: `apps/daemon/src/cloud/people.ts` is the tool, the `/api/people` and `/api/messages` routes, and the `messages` event that carries waiting cards to the app. A reply becomes a notice.
- App: `views/People.tsx` in Settings. Message cards are a kind in `waiting.ts` and `Waiting.tsx`, with the words editable in place.

Proven:
- By tests: the owner's name first, addresses, names kept apart, invites and their links, joining once, unknown chats still dropped, a card before anything is sent, the introduction once, the owner's changed words, Deny, Always and the cap, running out, a reply to the owner, a contact unable to answer a card, numbered answers where there are no buttons (`apps/cloud/test/people.test.ts`). The daemon's cards, notices, tool and answers (`apps/daemon/test/people.test.ts`).
- The booth, by tests: where booths stand, an assistant walking in and holding still, others walking round it, the receiver pose, initials, the bubble's lines (`packages/shell/test/booth.test.ts`); faces and what was just sent (`apps/cloud/test/people.test.ts`); who is in a booth and when it goes (`apps/daemon/test/people.test.ts`). In the app: the booth with its glass, the sign with a face and with initials, the bubble out and in, light and dark.
- In the app in the Browser pane, against a stand-in cloud running the worker's real People and Phone code over a fake Telegram: your name, adding Ana with an invite, her joining, the card, changing its words, Send, her reply as a notice, Deny sending nothing, light and dark.

Not proven:
- Anything against a real platform or the deployed worker.
- A real cloud run asking with `$EGG_API/message`.
- Teams and Google Chat invites: their replies need the conversation the invite message came from, which the adapters keep, but no real install was tried.
