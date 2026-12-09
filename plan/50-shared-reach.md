# 50 Shared reach

What this file decides: how a copy of Opal with no Cloudflare of its own still has chat apps and apps. They live on the shared worker, each copy's kept apart. Serves E8, E15 and E16 in [00-brief.md](00-brief.md). The channels themselves are [23-channels.md](23-channels.md), apps [41-app-events.md](41-app-events.md) and [43-app-actions.md](43-app-actions.md), the shared worker [34-publishing.md](34-publishing.md), a cloud of one's own [09-cloud-halves.md](09-cloud-halves.md).

## The decision

The shared features below require a network configured through `networkUrl` or `EGG_NETWORK_URL` ([34-publishing.md](34-publishing.md), E8).

The owner, 2026-12-06: chat apps and apps work on the shared worker by default. The card, saved logins and helpers' cloud computers stay on the person's own Cloudflare. The owner, 2026-12-09: apps means Opal's own catalog too ([58-connections.md](58-connections.md)), not only Composio.

| | No cloud of one's own | A cloud of one's own |
|---|---|---|
| Chat apps, apps, people | The shared worker | Their own worker |
| Helpers' cloud computers, the vault, model keys, the card, saved logins, calls, mail | Not there | Their own worker |

## A copy on the shared worker

- **Its key.** The Mac makes it, `egc_` and 64 hex characters, the first time it needs one. It is the bearer of every call. The worker keeps no list of keys.
- **Its id.** The first 16 bytes, in hex, of the SHA-256 of `egg-copy-v1:` and the key. The worker works it out from the bearer, so it looks nothing up.
- **Its hub.** A `Hub` object of its own, named `c:<id>`. The owner's is `egg`. No copy can reach another's chat apps, apps or messages: the name comes from the key and nothing else.
- **Its addresses.** A platform calls `/c/<id>/channel/<channel>` and `/c/<id>/source/<source>`. A catalog app's sign-in comes back to `/c/<id>/connect/back`, and its client document is `/c/<id>/connect/client.json`, so each copy is an app of its own to the app's sign-in server. The Mac calls the plain paths with its key.
- **Any deployment takes copy keys**, a person's own worker too. It costs nothing unused.

### What its key opens

Channels (connect, pair, remove, the main channel, asks and answers), people and messages between owners, sources (the key, apps, sign-ins, actions), Opal's catalog (looking, connecting, keys, removing), the nudge socket, and leaving. The list is `ROUTES` in `apps/cloud/src/copy.ts`.

### What it never opens

- A helper's object, the vault, model keys, the card, saved logins, calls: 403. A path with another copy's id: 401. The owner's own token on a `/c/` path: 404.
- Mail and phone calls as channels: mail is routed to a worker by a domain, a call is paid for by its key.
- A copy's hub never hands a message to a helper's object. So with the Mac asleep nothing answers: the first message waiting gets "My Mac is asleep. I will answer when it wakes.", once, and the Mac answers when it wakes.
- No voice notes heard, no routines started by an app's events: both need a cloud helper.

## On the Mac

`Reach` (`apps/daemon/src/cloud/reach.ts`) is the one place that says where chat apps and apps live.

- A cloud of one's own, when there is one. Else the shared worker, when the copy is on one. Else nowhere, and the rows say "Set up the cloud first".
- **Nothing is asked of the shared worker until something is kept there.** Before that the Mac answers reads itself: every channel as it starts, no source, no people, no catalog app. A copy that never connects anything makes no hub and no call. The one read before is looking in Opal's catalog, which the worker answers without a hub.
- The first thing kept (a chat app's key, the source's key, a catalog app) marks the copy begun. Then the nudge socket opens to the shared worker.
- Helpers' tools follow: messages to other owners and reading apps work once begun; calls and cloud apps still need a cloud of one's own.

## Moving to a cloud of one's own

- Chat apps and apps live on the new worker from then on. The Mac tells the shared worker to leave: each chat app and app is told to stop calling, then the hub's store is wiped. The copy's key is dropped when that has worked, and tried again at the next start when it has not.
- Nothing is carried over. A chat app paired on the shared worker is paired again, the source's key typed again, and each catalog app signed in to again. This is why setup puts the cloud first ([48-onboarding.md](48-onboarding.md)).

## In the product

One line, where a key is about to be typed with no cloud of one's own: "Kept on Opal's shared cloud". Nothing else changes: the same rows in Settings and in setup's pop-ups, without Email and Call, and without "It may see, away from this Mac" and the count of events.

## Known limits

- Anyone who knows the worker's address can make a key and a hub. Nothing limits how many or how fast. To do before Opal is handed to other people (row 10 of [13-open-decisions.md](13-open-decisions.md)).
- A shared copy's bot tokens and Composio key are sealed with the vault key of whoever runs the shared worker. That person could read them. A cloud of one's own is the answer for someone who minds, and the line above says where the key goes.
- One Composio project serves one worker ([41-app-events.md](41-app-events.md)): on the shared worker, one project serves one copy.

## Where it is

| | |
|---|---|
| `packages/schema/src/cloud.ts` | `COPY_KEY`, `COPY_ID`, `copyId`, `OWN_CHANNELS` |
| `apps/cloud/src/copy.ts` | Whose request it is, what a copy may ask, which hub serves it |
| `apps/cloud/src/hub.ts` | `leave`, and knowing it is a copy's |
| `apps/daemon/src/cloud/reach.ts` | `Reach` |
| `apps/daemon/src/cloud/` `phone`, `sources`, `people`, `chat-asks` | Ask through `Reach` |
| `apps/web/src/views/Channels.tsx`, `AppsPage.tsx` | The one line |

## Proven, and not

Proven 2026-12-06 with a stand-in for the network: the worker's rules on who may ask what (`apps/cloud/test/copy.test.ts`); on the Mac, nothing asked before something is kept, a chat app and the source's key going to the shared worker with the copy's key, a cloud of one's own taking over, the shared copy wiped once (`apps/daemon/test/reach.test.ts`).

Not proven: the shared worker deployed with this, a real chat app paired or app signed in to through it, `leave` on a live object (its store wiped and made again in one call), the Mac-asleep line sent by a real platform.
