# 24 Channel catalogue

What this file is: the chat channels considered for Opal, how each connects, and whether each fits Egg. The design is in [23-channels.md](23-channels.md). Researched on 2026-11-26. Sources are in [14-research-notes.md](14-research-notes.md).

## The test

A channel fits when its messages arrive at the worker as a webhook from an official API. Then nothing has to stay connected and nothing depends on the Mac.

| Fit | Means |
|---|---|
| A | Official webhook. Works with the Mac asleep and no machine awake |
| B | Needs a connection held open. Possible from a Durable Object, not proven |
| C | Needs a device, a phone number bridge or a process that never stops. Not for Egg |

"Checked" is yes when the connection method was read in a source on that date. Otherwise it is general knowledge: check before building.

## Fit A: build in this order

| # | Channel | Chat SDK adapter | Connects by | Checked | Note |
|---|---|---|---|---|---|
| 1 | Telegram | Yes | Bot API webhook | Yes | Free. Streams replies |
| 2 | Email | Gmail only | Cloudflare Email Service, straight into the worker | No | Free, everyone has it, no app to pair. Slow for chat |
| 3 | Slack | Yes | Events API over HTTP | Yes | Needs a workspace the owner can add an app to |
| 4 | Microsoft Teams | Yes | Bot webhook | No | Needs a work tenant and its admin |
| 5 | Google Chat | Yes | HTTP endpoint, service account | Yes | Needs a Workspace account |
| 6 | LINE | No | Messaging API webhook | No | Popular in Japan, Taiwan, Thailand |
| 7 | SMS | Yes (Twilio) | Twilio webhook | Yes | Paid per message. Works on any phone |
| 8 | WhatsApp | Yes (Cloud API) | Cloud API webhook | Yes | Ask the owner first: [13-open-decisions.md](13-open-decisions.md) |
| 9 | Messenger | Yes | Meta webhook | No | Whether Meta's assistant rule applies is not known |
| 10 | Instagram | Yes | Meta webhook | No | The same |
| 11 | Feishu / Lark | No | Event webhook | No | |
| 12 | WeCom | No | Callback webhook | No | |
| 13 | DingTalk | No | Webhook or stream | No | |
| 14 | QQ | No | Official bot webhook | No | |
| 15 | Zalo (official account) | No | Webhook | No | Vietnam |
| 16 | ntfy | No | HTTP publish | No | Notices only. Good for "applied", not for talking |

## Fit B: possible, with a held connection

| Channel | Chat SDK adapter | Connects by | Checked | Note |
|---|---|---|---|---|
| Discord | Yes | Slash commands by webhook. Plain messages need the Gateway socket | Yes | Commands alone fit A. A free chat needs the socket |
| Matrix | No | Sync connection to a homeserver | No | |
| Mattermost | No | Socket, or outgoing webhooks from the owner's server | No | Self-hosted |
| IRC | No | Socket | No | |
| Nostr | No | Relay sockets, encrypted DMs | Yes | |
| Twitch | Yes | Chat socket | No | Public chat, not private |
| X | Yes | Not read | No | |

## Fit C: not for Egg

| Channel | Why not |
|---|---|
| WhatsApp by an unofficial client | Against the terms, ban risk, a socket and state on disk |
| Signal | Runs `signal-cli` as a linked device that must stay up. A machine would stay awake and billed |
| iMessage | Needs a Mac that is on. The point is the Mac asleep |
| WeChat / Weixin, personal | Personal account, not an official bot API |
| Zalo, personal | Unofficial client, QR login |

## Rules for adding one

- Only fit A is built without asking the owner.
- Each channel is one adapter in the worker and one row in Settings, Channels. Pairing, the asleep flow and approvals are shared ([23-channels.md](23-channels.md)).
- Before building one, read its current docs and set its "Checked" to yes with the date.
- A channel with no buttons shows approvals as numbered replies.
