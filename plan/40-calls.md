# 40 Calls

What this file decides: how the owner talks to an assistant in a real phone call, how an assistant rings the owner or a contact, and what keeps that safe. Serves E8, E10 and E16 in [00-brief.md](00-brief.md). It builds on [23-channels.md](23-channels.md) and [30-reaching-others.md](30-reaching-others.md): a call is one more channel, named `call`. The owner decided on 2026-12-03: Telnyx for the number, direct SIP to GPT-Live, a Singapore number. Outside facts and sources are in [14-research-notes.md](14-research-notes.md), "Calls". What is proven and what is not: the last section.

## The commitment

The owner rings a number and talks to Opal, whether the Mac is awake or not. An assistant can ring the owner, and can ring a contact with one message the owner has seen. No audio passes through Opal.

## The path

| Leg | What carries it |
|---|---|
| The phone network to Telnyx | The owner's Telnyx number |
| Telnyx to OpenAI | A SIP connection of type FQDN to `sip.api.openai.com:5061`, TLS, SRTP. The number's translated number is the OpenAI project ID, so the call lands in that project |
| OpenAI to the worker | The webhook `live.transport.incoming`, signed (Standard Webhooks). The worker accepts or rejects over HTTPS |
| The worker to the call | A sideband WebSocket to the session, held by the `Hub` for as long as the call lasts. Events and tools only, no audio |
| OpenAI to Telnyx, for a call out | `POST /v1/live/sessions` with a SIP transport: Telnyx's proxy, and the digest credentials of a credential connection the worker made |

The voice is GPT-Live itself, speaking as Opal. It does no work. What the owner asks goes to the assistant exactly as a chat message does.

## Who is let in

- Only the paired number. A call from any other number is rejected with 486 and nothing is said. So is a call with no caller number, and a second call while one is live.
- Pairing is the three steps of every channel, with one change: the code is six digits. The owner rings the number while the code is on the screen, and keys the digits or says them. Three wrong tries end the call. That number is then the paired chat.
- With no code live, an unknown number is always rejected.
- A contact who rings is rejected. A contact is rung, never answered ([30-reaching-others.md](30-reaching-others.md)).
- A caller's number can be faked by someone who knows both numbers. Singapore has no caller attestation to check. A code keyed at the start of every call is not built: [13-open-decisions.md](13-open-decisions.md).

## What a call can do

The same as a chat, and no more. A call adds no way to change the workspace.

| On the call | Becomes |
|---|---|
| The owner asks for something | The helper model behind the voice calls `ask` with the request in the owner's words. It is a message from the paired chat: the local half takes it within 5 seconds, else the cloud half answers ([23-channels.md](23-channels.md), "Who answers") |
| The assistant's reply | Spoken, in the voice's own words (`session.commentary.append`). The voice says it is on it while the reply is on its way |
| An approval card, or a message waiting to go to a contact | Read out, ending with its answers: "Say once, always or deny", or "Say once or deny" for a payment or a sign-in. The helper calls `decide` with the answer, which goes to the same store the app writes to. A screen to take over is only said, with "Open Pip's screen in Opal": it cannot be done on a call, and a private link ([52-private-links.md](52-private-links.md)) cannot be said |
| The owner says goodbye | The helper calls `hang_up` |

- The helper has only those three tools. It knows nothing about the workspace, and is told to answer nothing about it from itself.
- Something for the owner that arrives when no call is live is kept, five lines at most for a day, and said first on the next call. It never makes the phone ring.
- Signing in, passkeys and CAPTCHAs are not done on a call. The voice says to open the assistant's screen.

## Calls out

| Call | Who asks | Rule |
|---|---|---|
| To the owner | An assistant: the tool `call_owner` on the Mac, `$EGG_API/call` on a cloud computer | One line to say when the owner picks up, then it is an ordinary call. Three a day across all assistants. It rings 40 seconds, then stops |
| To a contact | `message_person`, to a contact whose channel is Phone call | Every rule of [30-reaching-others.md](30-reaching-others.md): the card first, the exact words, the introduction once, Always per contact, the day's cap. The voice says the message, listens, says it will pass the answer on, and ends. Two minutes at most |

- What the contact says is written down and goes to the owner as one line, as data. The voice on that call has no tools and knows nothing but the message.
- A contact is added by phone number. There are no invites on this channel.
- Calls go out only to the country of the Telnyx number, 10 US dollars a day at most, two at once: set on the Telnyx outbound profile the worker makes.

## Limits

| Limit | Value |
|---|---|
| A call with the owner | 30 minutes, then the voice says so and it ends |
| Ringing out | 40 seconds |
| A call to a contact | 2 minutes |
| Calls at once | 1 |
| Calls in a day, in and out | 40 |
| Assistants ringing the owner | 3 a day |

## Setting it up

Settings → Chat offers Phone call after Opal sign-in or with a personal deployment (owner, 2026-12-15, E8, E16). Each copy connects its own number and provider accounts. The connection uses four settings.

| The owner types | From |
|---|---|
| OpenAI project ID | OpenAI, Settings, Project, General |
| OpenAI webhook secret | OpenAI, Webhooks: a webhook to the address Opal shows (Copy address), for `live.transport.incoming` |
| Telnyx API key | Telnyx, API keys |
| Telnyx number | A number bought in Telnyx |

- The OpenAI API key is the one already in Settings. It must belong to the same project as the webhook.
- With the Telnyx key the worker finds the number, makes the outbound profile, the FQDN connection to OpenAI and the credential connection for calls out, assigns the number, and sets its translated number. Remove undoes it.
- Copy SIP address gives `sip:<project>@sip.api.openai.com;transport=tls`, for an owner who sets Telnyx up by hand.
- Singapore ordering depends on the account and available numbers. Telnyx also reviews identity and address documents. See [14-research-notes.md](14-research-notes.md).

## The engine

- The model is one setting: `EGG_CALL_MODEL` on the worker, default `gpt-live-1`, the one Telnyx's guide uses. `gpt-live-1.1`, which the page uses ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)), is not confirmed over SIP.
- The helper is `gpt-6-luna` under Responses delegation, as in the page. Its tool calls reach the worker on the sideband and are run by the same loop the page uses (`drawerRunner` in `packages/voice`).
- **Fallback, not built**: if direct SIP into OpenAI fails for Telnyx numbers (one report says it has), Telnyx Media Streaming sends the call's audio to the worker over a WebSocket, and the worker relays it to a GPT-Live session. Audio then passes through Opal and the worker is billed for the whole call. Only the leg to OpenAI changes: pairing, tools, limits and the ledger stay.
- OpenAI has no SIP endpoint in Asia (global, `sip-eu`, `sip-in`). A call from Singapore crosses to the nearest. The delay is not measured.

## Usage and the room

- Voice time on a call is in the ledger as `voice`, at the same price as the page's voice, paid by the OpenAI key ([21-usage.md](21-usage.md)). The worker keeps each call's seconds and the helper's tokens; the daemon reads them when a call ends and when Opal opens, one row per call.
- Telnyx's own charges are on the owner's Telnyx account and are not in the ledger.
- In the room the assistant stands in a phone booth for as long as the call lasts, the phone icon on the sign and who is at the other end ([22-room-life.md](22-room-life.md), "Phone booth").
- The voice tone pass of [39-voice-tone.md](39-voice-tone.md) runs in the page, so it cannot apply: on a call the assistant has GPT-Live's own voice.

## Privacy

- A call is heard by the phone network, Telnyx and OpenAI. Nothing is recorded by Opal. The owner's words that reach the assistant are kept as any chat turn is.
- What a contact says on a call is kept as one line beside the contact, as a written reply is.

## As built

2026-12-03. The contract is `call` in `CHANNELS` and `CHANNEL_INFO`, the `calls` and `ring` routes in `packages/schema/src/cloud.ts`, and the shapes in `calls.ts` beside it.

- Worker, `apps/cloud/src/channels/`: `call.ts` is the adapter (the webhook's signature, the caller's number, what to send). `telnyx.ts` sets Telnyx up and takes it down. `call-session.ts` is what each kind of call is told and its tools. `call-live.ts` is the calls themselves: who is let in, accept and reject, the sideband, the tool loop, calls out, the limits. `store/calls.ts` keeps each call and the lines said while away.
- `phone.ts` hands a ringing call to it, gives a six-digit code where the adapter asks for one, and ends a card with its answers ("Say once, always or deny") where the adapter speaks.
- The `Hub` holds the sockets. While a call is live its alarm rings every 10 seconds to end what has run too long, and to attach again if the object was restarted.
- A duplicate webhook is dropped by its `webhook-id`, like any channel's call.
- Daemon: `apps/daemon/src/cloud/call-log.ts` reads `/calls` on a `call` nudge and on the wake, writes the ledger rows and keeps the booth. `call_owner` is a tool beside `message_person`.
- App: the Phone call chip in Settings, Chat is drawn from `CHANNEL_INFO` like the rest, with Copy address and Copy SIP address.

Proven:
- By tests (`apps/cloud/test/calls.test.ts`, `call-setup.test.ts`): the webhook's signature, an old timestamp and a duplicate; the caller's number from the SIP headers; an unknown caller rejected; pairing by keyed and by spoken digits, and three wrong tries; accept with the session Opal wants; busy; the tool loop for `ask`, `decide` and `hang_up` against a fake socket; a reply spoken; a line kept while away and said on the next call; the call out to the owner and its daily cap; a call to a contact with the card's words and the reply as data; the limits; what Telnyx is asked to make. The daemon's ledger rows and booth (`apps/daemon/test/call-log.test.ts`).
- In the app in the Browser pane, 2026-12-03, against a stand-in cloud running the worker's real `Phone` and call adapter over a made-up Telnyx: the Phone call chip, the four fields, Copy address and Copy SIP address, Connect, the six-digit code with Call and the number, light and dark.

Not proven:
- Anything against Telnyx or OpenAI. The owner has a Telnyx Pretrial account. A real call still needs a number and SIP access.
- That OpenAI accepts a SIP call from Telnyx at all (the report of a 400), the model name over SIP, and Telnyx's proxy as OpenAI's trunk for calls out.
- Every call the worker makes to Telnyx. That Remove takes down what was made there: the delete calls were not found in the pages read ([14-research-notes.md](14-research-notes.md)), so Remove tries them and goes on if one fails.
- That a socket from the `Hub` stays up for a whole call on Cloudflare.
- How long a reply takes to be spoken, and how the wait sounds.
