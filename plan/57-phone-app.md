# 57 Phone app

What this file decides: how a phone app reaches Opal on the owner's Mac from anywhere, with Cloudflare as the only thing between them and no Docker. Asked for on 2026-12-09. Serves E8, E15, E16.

A pinned host key, short-lived signed tickets, sealed pushes and number matching protect pairing. WebRTC carries traffic with Cloudflare Realtime TURN and a Durable Object per Mac for relay.

Which framework the phone app is written in is open: [13-open-decisions.md](13-open-decisions.md), row 52. Everything below is the same whichever is chosen. A reference client in TypeScript is in the tests.

## Who holds what

| Key | Kind | Made by | Kept |
|---|---|---|---|
| Host key | Ed25519 | The Mac, the first time a phone is added | `mobile.json` in the config folder, owner-only |
| Device key | P-256 (Secure Enclave or Keystore where there is one) | The phone, at pairing | The phone. Its public half on the Mac and in the room |
| Ticket key | P-256, signs ES256 tickets | The room, when it is made | The room's own storage |
| Push key | 32 random bytes per phone | The Mac, when a phone is admitted | The Mac and that phone |

- The Mac's id is the first 22 characters of base64url(SHA-256(host public key)). The room is named by it: `/m/<mac>/...` on the worker.
- The room keeps the first host key that opened it and refuses any other. The phone pins the host key from the QR code and refuses any Mac that cannot sign with it.
- A phone's id is made the same way from its public key.

## The room

One Durable Object (`MobileRoom`) per Mac, on the network this copy is on ([34-publishing.md](34-publishing.md)): the shared worker by default, so a phone needs no Cloudflare of one's own (E15). Sockets hibernate, so a room with only the Mac connected costs almost nothing.

- The Mac keeps one socket open to its room while a phone is paired or a pairing is open, and none otherwise. To be let in it signs `opal host|<mac>|<time>` with the host key; the time must be within a minute and later than the last one used.
- Phones reach the room with a ticket. The room never reads what passes between a phone and the Mac: it carries sealed text, numbered by session.
- Routes, all open (the keys are the proof, not a cloud token):

| Route | Who | What |
|---|---|---|
| `GET /m/:mac/host` | Mac | The Mac's socket, by signed headers |
| `POST /m/:mac/pair` | Phone | A pairing code, the phone's public key and name |
| `GET /m/:mac/pair/:id` | Phone | Waiting, admitted (with the phone's id) or refused |
| `POST /m/:mac/ticket` | Phone | A ticket, for a signature by the device key |
| `GET /m/:mac/jwks` | Anyone | The room's ticket key |
| `GET /m/:mac/phone?ticket=` | Phone | The phone's socket to the Mac |
| `POST /m/:mac/ice` | Phone, Mac | TURN credentials, with a ticket |
| `GET /m/:mac/inbox` | Phone | Sealed pushes kept for it, with a ticket |

## Pairing

1. The owner presses Add phone in Opal on the Mac. The Mac makes a one-use code (16 random bytes) and gives the room only its hash, for 5 minutes (`PAIR_MS`).
2. Opal shows a QR code: `opal://pair?u=<room>&k=<host key>&c=<code>`. The phone pins `k` and checks that the room's name is the id of `k`.
3. The phone makes its device key and posts the code, its public key and its name. The room marks the code used and tells the Mac. With the Mac asleep the phone is told so, and the code stays unused.
4. Number matching: both ends work out a number from 10 to 99 from SHA-256 of `opal pair`, the host key, the device key and the code. The phone shows it. The Mac shows three numbers, one of them right. The owner presses the one on the phone. A wrong press refuses that phone and ends the code.
5. The Mac admits the phone: it keeps its public key, makes its push key and tells the room. The phone, asking, learns its id.

Why the number: a photo of the QR code is not enough. Someone who uses the code first gets a different number from the one on the owner's phone, and the owner's phone shows nothing to match.

Signing in again reuses this sign-in: an approval with number matching, from a place where the owner already is in Opal. That is the Mac. `/api/phones` is closed to private links and to phones (`LINK_CLOSED`), so nothing reached from outside can add a phone (E8). Signing into the network account ([34-publishing.md](34-publishing.md)) is not needed and not asked.

## Tickets

- ES256, five minutes (`TICKET_S`). Header `kid`; claims `iss` `opal-room`, `aud` the Mac's id, `sub` the phone's id, `iat`, `exp`, `ep` (the room's epoch), `jti`.
- Asked for with a device signature over `opal ticket|<mac>|<device>|<time>`, the time within a minute and later than the last. Signatures are raw r‖s (WebCrypto's form).
- Forgetting a phone removes it from the Mac and the room, closes its sockets and raises the epoch, so every ticket already given stops working. The other phones ask again.
- A ticket lets a phone into the room and to TURN. It does not let it into Opal: the Mac checks the phone's own signature on every session (below), so a room that lied could not add a phone.

## The sealed channel

The same frames go over the room's socket and over a WebRTC data channel, so the room relay is a fallback, not a different protocol.

1. The phone sends `hi`: its ticket, a new X25519 key and a nonce, signed by its device key over `opal hi|<mac>|<device>|<x25519>|<nonce>`.
2. The Mac checks the phone is one it admitted and the signature. It answers `hey`: its own new X25519 key, signed by the host key over `opal hey|<mac>|<device>|<phone x25519>|<mac x25519>|<nonce>`. The phone checks it with the pinned key.
3. HKDF-SHA256 over the shared secret, salted with the nonce, gives one AES-256-GCM key each way. Every frame is a counter and the sealed text; a counter that does not go up is dropped.
4. The first sealed message from the Mac is the phone's push key.

Inside, the phone asks Opal what Opal's own page asks: `ask` with a method, a path and a body, answered with a status and a body. It may ask for exactly what a private link may ([52-private-links.md](52-private-links.md), decision 48): never the wallet, saved logins, model keys, settings, setup, the account, a shell or the terminal (E8).

## WebRTC and TURN

- The phone and the Mac swap WebRTC offers, answers and candidates as sealed messages over the room, so the room never sees them. Each side checks the other's DTLS fingerprint inside the sealed channel, signed by the key it pinned.
- ICE servers come from Cloudflare Realtime TURN: the worker posts to `rtc.live.cloudflare.com/v1/turn/keys/<TURN_KEY_ID>/credentials/generate-ice-servers` with the key's secret and a one-hour `ttl`, and hands back `iceServers`. Only with a ticket, or to the Mac's socket.
- Without `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` set on the worker, ICE is Cloudflare's STUN alone and the room relay carries what WebRTC cannot.
- When a data channel opens, the sealed channel moves onto it and the room socket stays as the way back.

## Sealed pushes

- The Mac seals each push with AES-256-GCM under a key made by HKDF from that phone's push key, bound to the Mac's and phone's ids. The room keeps the blob for the phone (50 at most, 7 days) and never reads it.
- Kinds: `reply` (Opal answered), `asks` (a helper waits for a yes), `done`, `failed`. A push carries a title of a few words and an id to open, nothing more (E16).
- Delivery to the phone's own notification service (APNs, FCM, Web Push) is chosen with the framework. Until then the phone reads its inbox when it opens.

## Where it is

| Part | File |
|---|---|
| Shared crypto and messages | `packages/schema/src/mobile.ts`, `mobile-seal.ts` |
| The room | `apps/cloud/src/mobile/` (`room.ts` the logic, `object.ts` the Durable Object, `ticket.ts`, `turn.ts`, `router.ts`), `apps/cloud/src/store/mobile.ts` |
| The Mac | `apps/daemon/src/mobile/` (`store.ts` keys and phones, `room-socket.ts`, `pairing.ts`, `channel.ts`, `mobile.ts`, `routes.ts`) |
| Daemon routes | `GET /api/phones`, `POST /api/phones/pair`, `POST /api/phones/pair/:n` (the number pressed, 10 to 99), `DELETE /api/phones/:id` |

## Known limits

- One Mac per room, any number of phones. A phone paired with two Macs holds two pinned keys.
- The room's ticket key is in its own storage, not sealed with the vault key. It can only let a phone reach the room, not into Opal.
- A room nobody opens is kept. Clearing rooms unused for 90 days is not built.

## State

Built 2026-12-09: the room, pairing with number matching, tickets, the relay and sealed pushes into the inbox, on the Mac and the worker.

Proven by tests:
- The room (`apps/cloud/test/mobile.test.ts`): the host key pinned, signed and fresh; a code used once and only for 5 minutes; asleep; admit and refuse; tickets signed, checked, expired, and stopped by forgetting; the relay both ways; TURN with and without its key; the inbox.
- The Mac (`apps/daemon/test/mobile.test.ts`): the host key made once and kept owner-only; the QR; the three numbers and a wrong press; a reference phone through the handshake, an ask, a refused path, a replayed frame and a forged hand; a sealed push opened only by its phone.
- The shared crypto (`packages/schema/test/mobile.test.ts`).

Not built:
- The phone app itself (row 52), its notification delivery, and Add phone and the three numbers in Opal's page. The daemon routes are there for them.
- WebRTC on the Mac. The likely library is `node-datachannel`; check it before building. Until then everything goes by the relay, and the Mac ignores `rtc` and `ice`.
- Pushes from Opal's events (`reply`, `asks`, `done`, `failed`). `Mobile.push()` seals and sends; nothing calls it yet.
- `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` are optional worker secrets and not yet set on the owner's worker.

The QR also accepts `http://127.0.0.1` and `localhost` rooms, for tests and a local worker.

Not proven: a deployed room, real TURN, a real phone.
