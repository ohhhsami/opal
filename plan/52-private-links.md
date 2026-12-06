# 52 Private links

What this file decides: how the owner sees Opal, or a helper's screen, from a card in their chat when the card cannot be answered there. Asked for by the owner on 2026-12-06. Serves E8, E15, E16.

## What a link is

- An address on the owner's own worker that shows one thing, to one browser, for 5 minutes (`LINK_MS`).
- Asked for from a card in the owner's chat, or by typing `/link`. Never made unasked, and never sent anywhere but the paired chat.
- The owner presses Done, or the 5 minutes pass: the link is destroyed. Its row is dropped, what was open through it closes, and its address answers "This link has ended" from then on.
- One at a time. A new link ends the one before.

| Kind | Shows | Hosted by | Mac asleep |
|---|---|---|---|
| `screen` | A helper's cloud computer, in control | The worker alone | Works |
| `opal` | Opal's own UI on the Mac, opened where the card points | The worker, relaying to the Mac | "My Mac is asleep. No link until it wakes." |

## Where one is offered

- Only on the owner's own cloud (hub `egg`), never a copy's hub on the shared worker ([50-shared-reach.md](50-shared-reach.md)), and only once a chat app is connected, which is when the worker learns its public address.
- A screen to take over ([09-cloud-halves.md](09-cloud-halves.md)): the card gets "Open screen" after Done and Not done. With links on, the card no longer ends "Open Pip's screen in Opal."
- What Opal on the Mac asks (a held change, a message waiting to go): the card gets "Open in Opal" after its own answers. The Mac marks which asks are better looked at (`link` on the ask); a world post is not.
- The link's button is numbered last, like any option. It is not an answer: the card stays waiting, and its own numbers still answer it.
- `/link` in the chat opens Opal itself.
- Never on a call ([40-calls.md](40-calls.md)): an address cannot be said.
- The reply is two lines: "Private link, 5 minutes:" and the address. When none can be made: "No link right now. Answer in Opal."

## Opening one

1. The address is `/l/<token>`. It shows a door: Opal's mark, the name ("Pip's screen", "Opal"), an Open button, "5 minutes". An ended link shows a link with a cross on it over "This link has ended" (`apps/cloud/src/links/pages.ts`). Opening is a press (a POST), so a chat app's preview of the address opens nothing.
2. The press gives that browser a session cookie (`__Host-opal-link`: Secure, HttpOnly, SameSite=Lax, gone with the link) and sends it on. From then on the address lets only that browser back in.
3. A `screen` link goes to `/l/`, the worker's own page: the screen through noVNC, the time left, Keyboard (for a phone) and Done.
4. An `opal` link goes to the place in Opal the card is about (`/?waiting=<id>` opens what waits; `deepOf` keeps it a path of Opal's own). Opal shows a small bar with the time left and Done (`LinkBar`, shown only when Opal is not on its own address).
5. Done on a screen asked from a card also answers the card as Done. Done in Opal answers nothing: the owner answered there.

## What it keeps closed

- The token (32 random bytes) and the session are kept as SHA-256 only. Nothing in the worker's store opens a link.
- While an `opal` link lives, that one browser's requests to the worker go to Opal on the Mac. Every other caller sees the worker as before.
- Some of Opal never passes, checked on both sides by the same function (`linkCarries` in `packages/schema/src/links.ts`): the wallet, saved logins, model keys, settings, setup, onboarding, the account, cloud setup, a helper's shell, the terminal, and the ChatGPT and Claude sign-ins. A path is decoded, its doubled slashes folded and its case lowered before the check; a path that names another host is refused.
- One socket passes: a helper's screen (`linkJoins`). No terminal.
- A request body is at most 16 MiB (`TUNNEL_BODY`). Hop and session headers are not carried (`carried`).
- Every answer through a link says not to be stored or indexed.

## The tunnel

How the worker reaches Opal on a Mac that has no address of its own.

- Making an `opal` link nudges the local half (`link` on the nudge socket). It opens one WebSocket to `GET /links/:id/tunnel` with its bearer token, and the address goes to the chat only once that socket is open (8 seconds, else "asleep").
- The worker sends each request down it and the Mac answers from Opal on its own port: JSON for the head (`TunnelDown`, `TunnelUp`), binary frames of at most 256 KiB for bodies and socket messages.
- The Mac's end (`LinkTunnel`) serves one link, never past its 5 minutes whatever it is told, and comes back if the socket drops while the link lives. Told `over`, it stops.
- This is the one way anything outside the Mac reaches the daemon ([01-architecture.md](01-architecture.md)). It exists only while a link the owner asked for lives.

## Where it is

| Part | File |
|---|---|
| Shapes, limits, the closed paths | `packages/schema/src/links.ts` |
| Links, their pages, the relay | `apps/cloud/src/links/`, `apps/cloud/src/store/links.ts`, `apps/cloud/frame/link.ts` |
| The door in the worker, the hub's wiring | `apps/cloud/src/links/door.ts`, `apps/cloud/src/index.ts`, `apps/cloud/src/hub.ts` |
| The card's button, `/link` | `apps/cloud/src/channels/cards.ts`, `phone.ts` |
| The Mac's end | `apps/daemon/src/cloud/link-tunnel.ts`, `phone.ts`, `chat-asks.ts` |
| The bar in Opal | `apps/web/src/LinkBar.tsx` |

## Known limits

- An embedded website and a sandboxed embed's own requests do not load through a link: they live on another host.
- While an `opal` link lives, that browser sees Opal at the worker's address in place of the worker's own pages.
- The Mac's end waits on a slow socket rather than measuring it.

## State

Built 2026-12-06.

Proven by tests:
- The worker (`apps/cloud/test/links.test.ts`, `link-cards.test.ts`): off on a copy's hub or with no address; the door, one browser, hashes only; Done destroys and answers the card; the 5 minutes; one at a time; asleep; the relay; closed paths; `over`; a dropped tunnel; the card's button on each kind of card and `/link`.
- The Mac (`apps/daemon/test/link-tunnel.test.ts`, `chat-asks.test.ts`): the dial with its token, a request and a large body relayed, refusals without asking Opal, the screen socket, `over`, coming back, never past 5 minutes.
- The shared checks (`packages/schema/test/links.test.ts`).

Looked at in headless Chrome on 2026-12-06, the worker's real `Links` and the Mac's real `LinkTunnel` joined by a stand-in for the worker's sockets, against a session-own Opal:
- A preview of the address opens nothing. The press lands where the card points; Opal renders through the relay with its bar; loading it asks for nothing a link refuses, and the closed paths answer 403.
- A second browser gets "This link has ended". Done drops the row, closes the Mac's tunnel and shuts the same browser out.
- The screen page on a phone-size view, with no machine behind it ("Waking"); its Done answers the card.

Not proven:
- A deployed worker, a real phone, a real chat app's button and preview.
- A helper's screen through a link with a machine behind it, and its Keyboard.
