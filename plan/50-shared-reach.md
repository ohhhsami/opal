# 50 Shared reach

What this file decides: how a copy of Opal with no Cloudflare of its own still has chat apps, apps and helpers' cloud computers. They live on the shared worker, each copy's kept apart. Serves E8, E15 and E16 in [00-brief.md](00-brief.md). The channels themselves are [23-channels.md](23-channels.md), apps [41-app-events.md](41-app-events.md) and [43-app-actions.md](43-app-actions.md), the shared worker [34-publishing.md](34-publishing.md), a cloud of one's own [09-cloud-halves.md](09-cloud-halves.md).

## The decision

Opal ships the shared worker address; `networkUrl` or `EGG_NETWORK_URL` can override it ([34-publishing.md](34-publishing.md), E8).

The owner, 2026-12-06: chat apps and apps work on the shared worker by default. The card, saved logins and helpers' cloud computers stay on the person's own Cloudflare. The owner, 2026-12-09: apps means Opal's own catalog too ([58-connections.md](58-connections.md)), not only Composio. The owner, 2026-12-09, later: every copy has helpers' cloud computers by default, with no Cloudflare account. The least sign-in is the one Opal account ([34-publishing.md](34-publishing.md)), a passkey, so strangers cannot start machines without limit (E8).

| | No cloud of one's own | A cloud of one's own |
|---|---|---|
| Chat apps, apps, people | The shared worker | Their own worker |
| Helpers' cloud computers, with the model keys they think with | The shared worker, once signed in to Opal | Their own worker |
| The vault, the card, saved logins, calls, mail, Opal's cloud half | Not there | Their own worker |

## A copy on the shared worker

- **Its key.** The Mac makes it, `egc_` and 64 hex characters, the first time it needs one. It is the bearer of every call. The worker keeps no list of keys.
- **Its id.** The first 16 bytes, in hex, of the SHA-256 of `egg-copy-v1:` and the key. The worker works it out from the bearer, so it looks nothing up.
- **Its hub.** A `Hub` object of its own, named `c:<id>`. The owner's is `egg`. No copy can reach another's chat apps, apps or messages: the name comes from the key and nothing else.
- **Its addresses.** A platform calls `/c/<id>/channel/<channel>` and `/c/<id>/source/<source>`. A catalog app's sign-in comes back to `/c/<id>/connect/back`, and its client document is `/c/<id>/connect/client.json`, so each copy is an app of its own to the app's sign-in server. The Mac calls the plain paths with its key.
- **Any deployment takes copy keys**, a person's own worker too. It costs nothing unused.

### What its key opens

Channels (connect, pair, remove, the main channel, asks and answers), people and messages between owners, sources (the key, apps, sign-ins, actions), Opal's catalog (looking, connecting, keys, removing), the nudge socket, and leaving. The list is `ROUTES` in `apps/cloud/src/copy.ts`.

### Helpers' computers

- **Key and session.** A helper's routes (`/hatchlings/<id>/…`) and the model keys (`/keys`) need the copy's key and the owner's Opal session in `x-egg-session`. Without the session: 403 "Sign in to Opal first", and the Mac signs out so the page offers the sign-in again.
- **Its objects.** A copy's helper is the object `<copy id>-<helper id>`, its files in R2 under that name. The Mac still calls it by the helper's id. `whose.ts` in the worker names them.
- **Its model keys** come from its own hub only. The worker's own `ANTHROPIC_API_KEY` is never lent to a copy.
- **Five computers an account.** The `Accounts` object counts them; the sixth is refused with "No room for another computer". Removing a computer frees its place.
- **Not on the shared worker:** keepers' automatic computers (`hatchlings/keepers.ts`) and Opal's own cloud half. A copy's chat is answered by the Mac.

### What it never opens

- The vault, the card, saved logins, calls: 403. A helper's object or model keys without the owner's Opal session: 403. A path with another copy's id: 401. The owner's own token on a `/c/` path: 404.
- Mail and phone calls as channels: mail is routed to a worker by a domain, a call is paid for by its key.
- A copy's hub never hands a message to a helper's object. So with the Mac asleep nothing answers: the first message waiting gets "My Mac is asleep. I will answer when it wakes.", once, and the Mac answers when it wakes.
- No voice notes heard, no routines started by an app's events: both need a cloud of one's own.

## On the Mac

Opal sign-in is an optional bullet in onboarding’s Connections step, alongside chat apps, apps and the card. It unlocks helpers’ computers and publishing, and a saved account marks the bullet done. Model and voice setup open without an Opal account. Account routes also work before a workspace exists. Cloudflare authorization belongs to the host’s deployment, never to this onboarding flow (E2, E8, E16).

`Reach` (`apps/daemon/src/cloud/reach.ts`) is the one place that says where chat apps and apps live.

- A cloud of one's own, when there is one. Else the shared worker, when the copy is on one. Else nowhere, and the rows say "Set up the cloud first".
- **Nothing is asked of the shared worker until something is kept there.** Before that the Mac answers reads itself: every channel as it starts, no source, no people, no catalog app. A copy that never connects anything makes no hub and no call. The one read before is looking in Opal's catalog, which the worker answers without a hub.
- The first thing kept (a chat app's key, the source's key, a catalog app) marks the copy begun. Then the nudge socket opens to the shared worker.
- Helpers' tools follow: messages to other owners and reading apps work once begun; calls and cloud apps still need a cloud of one's own.
- **Computers** (`Reach.computers`): the shared worker and the owner signed in to Opal. `LocalHalf.connected` is then true, and `LocalHalf.own` stays false for everything that needs the owner's own cloud. A helper with no computer shows "Sign in for a computer" until then.

## Moving to a cloud of one's own

- Chat apps and apps live on the new worker from then on. The Mac tells the shared worker to leave: each chat app and app is told to stop calling, then the hub's store is wiped. The copy's key is dropped when that has worked, and tried again at the next start when it has not.
- Nothing is carried over. A chat app paired on the shared worker is paired again, the source's key typed again, and each catalog app signed in to again. This is why setup puts the cloud first ([48-onboarding.md](48-onboarding.md)).

## In the product

One line, where a key is about to be typed with no cloud of one's own: "Kept on Opal's shared cloud". Nothing else changes: the same rows in Settings and in setup's pop-ups, without Email and Call, and without "It may see, away from this Mac" and the count of events.

## Known limits

- Anyone who knows the worker's address can make a key and a hub. Nothing limits how many or how fast. To do before Opal is handed to other people (row 10 of [13-open-decisions.md](13-open-decisions.md)). Computers are behind an account, and accounts are limited by address (10 new ones in 10 minutes), not by person.
- Every copy's computers run on, and are paid for by, the Cloudflare account of whoever runs the shared worker.
- A copy's model keys and Claude subscription token are sealed there with that person's vault key, as the bot tokens are.
- Moving to a cloud of one's own does not remove the computers left on the shared worker; they sleep and free no place.
- A shared copy's bot tokens and Composio key are sealed with the vault key of whoever runs the shared worker. That person could read them. A cloud of one's own is the answer for someone who minds, and the line above says where the key goes.
- One Composio project serves one worker ([41-app-events.md](41-app-events.md)): on the shared worker, one project serves one copy.

## Where it is

| | |
|---|---|
| `packages/schema/src/cloud.ts` | `COPY_KEY`, `COPY_ID`, `copyId`, `OWN_CHANNELS` |
| `apps/cloud/src/copy.ts` | Whose request it is, what a copy may ask, which hub serves it |
| `apps/cloud/src/whose.ts` | A copy's helper object and hub by name |
| `apps/cloud/src/network/computers.ts` | The session header, five computers an account |
| `apps/cloud/src/hub.ts` | `leave`, and knowing it is a copy's |
| `apps/daemon/src/cloud/reach.ts` | `Reach` |
| `apps/daemon/src/cloud/` `phone`, `sources`, `people`, `chat-asks` | Ask through `Reach` |
| `apps/web/src/views/Channels.tsx`, `AppsPage.tsx` | The one line |
| `apps/web/src/views/HatchlingRoutine.tsx` | "Sign in for a computer" |

## Proven, and not

Proven 2026-12-06 with a stand-in for the network: the worker's rules on who may ask what (`apps/cloud/test/copy.test.ts`); on the Mac, nothing asked before something is kept, a chat app and the source's key going to the shared worker with the copy's key, a cloud of one's own taking over, the shared copy wiped once (`apps/daemon/test/reach.test.ts`).

Proven 2026-12-09 the same way: a helper's routes with and without the session, two copies' helpers kept apart, the count of five (`copy.test.ts`); on the Mac, computers asked with the copy's key and the session (`reach.test.ts`).

Verified 2026-12-15: the bundled endpoint answers `/account` (200). The account link before any workspace, the saved account after a new App, and sign-out pass against a stand-in worker. In headless Chrome, Model opens unsigned, Connections shows all four rows with the sign-in explanation, browser linking marks the account done, a reload keeps it checked, Skip continues, and no Cloudflare deployment is requested.

Not proven: a real computer started for a copy, a real chat app paired or app signed in to through it, `leave` on a live object (its store wiped and made again in one call), the Mac-asleep line sent by a real platform.
