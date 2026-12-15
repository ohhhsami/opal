# 34 Publishing

What this file decides: putting a website, an HTML file or a document online at an address, who may open and edit it, the public list, playing together, sign-in for visitors, and where all of it sits at home. Serves E1, E3, E8, E11, E16. Owner asked for it on 2026-11-30.

What the assistant may do here alone, must ask about or may never do is its access row "Publish" ([56-helper-charter.md](56-helper-charter.md)).

## The network

- **The network is a worker.** It hosts accounts, published items, the public list and rooms ([09-cloud-halves.md](09-cloud-halves.md)). Opal uses the saved `networkUrl`, then the deployment’s `EGG_NETWORK_URL`, then the owner’s `cloudUrl`. Without any of these, Opal runs locally. The shared service address ships in Opal (`https://opal.land`); an empty `EGG_NETWORK_URL` disables it for isolated tests. A shared worker can provide chat apps, connections and helper computers ([50-shared-reach.md](50-shared-reach.md), E8).
- **Nothing here touches a model sign-in.** An Opal account is not a Claude or OpenAI sign-in ([13-open-decisions.md](13-open-decisions.md) row 10 still stands).

## Accounts

- **Passkeys only.** An account is a name and a passkey (WebAuthn, discoverable, so signing in asks for nothing typed). The device must verify the person (touch, face or PIN). No password exists to steal, guess or phish, and no mail to set up.
- **Public addresses (E8, E14, E16).** `https://opal.land/` redirects to Everyone at `/world`. Visitors enter with their account if signed in, or as a guest ([35-world.md](35-world.md)). Sign-in stays at `/account`, public links at `/s/<id>` and worlds at `/w/<id>`. Old links and callbacks on the original Worker address keep working.
- **Passkeys belong to the current domain.** Registration and sign-in use the host being visited. On `opal.land`, the account cookie uses the `__Host-` prefix. There is no earlier-domain sign-in option (owner, 2026-12-15, E16).
- **Signing in happens on the network's own pages** (`/account`), because a passkey belongs to that address. Those pages run only the network's own scripts, cannot be put in a frame, and take a sign-in only from themselves.
- **Opal on this computer is linked the way a native app signs in.** Opal makes a secret and asks for a code; the owner opens `/account/link?code=` and says yes; the network sends that browser back to Opal on `127.0.0.1` with a grant; only the secret and the grant together are worth a session, once, within ten minutes. A link sent by someone else gives them nothing: the grant never leaves the computer of whoever said yes.
- **A session is a signed token** (HMAC: account, name, issued, expiry), checked by the worker with no lookup. A full one lasts 30 days: a visitor's browser holds it in a cookie scripts cannot read, Opal holds it in its keys file. Anything that changes something also checks the account has not ended its sessions since ("Sign out everywhere").
- **A visiting token** lasts 12 hours and only opens things. It is what a page inside Opal is given, and the only kind taken from an address.
- **One address may try ten new accounts and thirty sign-ins in ten minutes.**
- **Where the owner signs in**: the Account row in Settings, under Connected. The same button is in Published and in the share sheet. It opens the network's page in a new tab, in the click itself so the browser allows it. If the tab is refused, the button becomes a link to it.
- **The browser account page** draws the studio's idle glass orb with the same WebGL2 shader and colours in light and dark. The mark beside Opal's name shows the same frame. Reduced motion holds it still, and CSS supplies both sizes without WebGL (E14, E16). Sign in opens the passkey prompt. Create an account opens the name field and passkey setup. Linking shows the signed-in name beside one approval.
- **Publishing needs an account.** Visiting does not.

## A published thing

| Field | Values |
|---|---|
| `id` | 16 random characters. The address is `/s/<id>`, for ever |
| `title`, `about` | Shown in lists. Title only is asked for |
| `kind` | `site` (real files) or `document` (rich text) |
| `visibility` | `public`: in the public list, anyone opens it. `private`: not in the list; opens for whoever has the address |
| `together` | Off, or on: everyone sees each other's cursors and shares one state |
| `edit` | Who may change a thing that is together: `owner`, `people` (named accounts), `signed-in`, `anyone`. Everyone else views |
| `people` | Account names with `view` or `edit` |
| `login` | `none`, or `egg`: the site opens only for a signed-in visitor and is told who they are |
| `source` | The page or file in the workspace it came from, so publishing again updates the same address |
| `topics` | Up to four plain words it is about. Things that share topics stand together in the world ([35-world.md](35-world.md)) |
| `thumb` | A stamp of its picture, taken when it is published, public or private. Empty: none yet |

- **Decided when it is built.** The assistant that makes the site says `kind`, `together`, `login` and `topics` in `opal.site.json` beside the site's files. Existing sites can keep their settings under the old filename. When both names exist, Opal uses the new file. The owner chooses only public or private, and who edits.
- **A site with its own sign-in** (another provider) is just a site: it brings its own code and talks to its own service. Opal adds nothing.
- **Anything already in the workspace can be published later**: a website page, an HTML file, a document. Unpublishing removes the files and the address.
- **One thing, one address.** Publishing again from the same source, or with the same title as something of the owner's already online, is a new version of it: it keeps that address and how it is seen, now from the new source (`replaces` on the put). Never a second copy (owner, 2026-11-30, after one shop was online three times). Assistants had published draft HTML files of the shop as previews, then its page. So the `publish` tool also refuses a new address while the owner has things online unless the assistant names `replaces` (a new version) or says `new` (a different thing the owner asked to share), and a site is published from its page, never from a file copy or to preview.

When Opal publishes during a build, it reads the page and its site files together from that run’s build folder, including a page created in this turn. Publishing stages the complete package as a revision. Opal opens the sealed candidate in a visitor browser and checks the bridge and page errors. A menu can use a form for search or filters. When a site promises to save a visitor record, its builder supplies the `verify` interaction in `opal.site.json`. Opal runs every declared check and reads the expected record from the candidate’s isolated store before promotion. Promotion compares the expected live version, and Share can restore the previous complete package (E1, E8, E16).

## How it is served

- `/s/<id>` is Opal's own frame page. The frame requests files at `/s/<id>/r/<revision>/<path>`. Older pages retain their `/s/<id>/~/<path>` assets, sent with `Content-Security-Policy: sandbox`, so a site runs with no address of its own however it is opened: no cookies, no storage, no reading the visitor's session or calling the network as them. This is the same wall as an `Embed` on a page ([04-ui-library.md](04-ui-library.md)).
- `login: egg` guards the frame, the room and the data. The site's static files are still served to whoever asks for them by path.
- The frame gives the site a bridge (`window.egg`, by `postMessage`): `egg.user()`, `egg.signIn()`, `egg.data` (the page's query results as they were when published), and for a thing that is together `egg.room` (shared `state`, `send` and `on` for passing events, `peers`), and `egg.mine` (a small store per visitor, for a site with login).
- The frame draws the cursors, the faces of who is here, and a share corner. No other chrome (E16).
- Every frame holds one socket to the thing's room, also for a thing nobody is in together: there it carries nothing, and only says the thing is open and whether its page is in front. That is how the owner's list counts who is here (`here` beside `sites` on `GET /sites/mine`). A thing opened by its files' address, outside the frame, is not counted.
- A document's frame is an editor (Tiptap) on the shared state: one caret per person, read-only for a viewer.
- Files are in R2 under `sites/<id>/`. Up to 2,000 files and 500 MB a site.

## Together

- One object per published thing (`Site`). It holds the thing's settings, the shared state and who is connected, over hibernating WebSockets, so an idle room costs nothing.
- **A table of its own.** A thing shared as a game in the world is opened at a room key (`/s/<id>/room?room=`), which has its own shared state and its own people; the address alone is still the one room everyone shares. At a table anyone signed in may play ([35-world.md](35-world.md)).
- Games opened on the action protocol pin their revision. The room validates moves against the stored board and manifest rules, orders the outcomes, and returns the original receipt for a replay. Saved games using Yjs retain their room and assets.
- A collaborative document’s shared state is a Yjs document. The object relays and stores updates; it drops updates from a viewer. Presence (name, colour, cursor) is Yjs awareness.
- A site never loads Yjs: the frame holds the document and passes `state` changes across the bridge.

## The public list

- Search is keyword search (SQLite FTS5, prefix matching, ranked by bm25 with newer first on a tie) over title, about and owner.
- **Search first.** Nothing is listed until something is typed: a list of everything, in no order worth reading, does not scale (owner, 2026-11-30). In the world, the same search answers with places ([35-world.md](35-world.md)); things there are drawn only round the person, ten to a topic.
- **Built to be large.** The list is cut into 16 shards by id, each its own object with its own database (10 GB each). A search asks every shard at once and merges by rank; a page is 24 and continues from a cursor. Listing without a query is newest first, merged the same way. Past that, the move is D1 with read replicas per shard: the contract does not change.
- Only public things are in it. Turning a thing private or unpublishing removes its row at once.

## At home

Publishing is a quiet option, never the main thing (owner, 2026-11-30). Nothing pushes it: no list of what could be published. Share sits outside More in the top bar (owner, 2026-11-30). In the 3D world, resting on the top edge reveals the bar ([35-world.md](35-world.md)).

- **The web is left of Home.** A sideways flick over Home opens the web even in a fresh workspace. A left swipe from a personal view opens Published. Swiping back restores that same view and its position. A horizontally scrollable pane takes the gesture until its edge (E3, E9). The narrow rail shows two dots, with the current side darker. When the rail opens, the dots reveal a globe and a person on a quiet segmented control. The selected half shares the Home row’s surface, soft shadow and accent-coloured icon (E6). Hover or keyboard focus shows a tooltip beneath the icon with World or the owner’s full greeting name (You if unavailable). World opens the web, and the personal button returns to the room. With a workspace page, saved file, canvas item or publication, World lands on Published. An empty workspace lands in the 3D world (owner, 2026-12-04, E3, E16). Share at Home opens Published directly. The web rail lists Everyone and Published. The personal rail holds Home and Mission Control (E3, E16). Published shows what the owner has put online as a gallery (owner, 2026-11-30, after calling the list lame): a tile is the thing's picture over one line with its name, how many people are in it now, public or private, a pin (shown when the tile is rested on, lit once pinned) and its gear. A pinned thing joins the Published rail under Everyone and Published, and pressing it there opens the thing itself; it is unpinned from the tile or the rail, kept on this computer, and gone from the rail once the thing is no longer online (owner, 2026-12-04). The gallery never scrolls: the space is measured, whole rows of up to four are shown, and the rest is pages, with a filter once there is more than a page. So it reads the same with five things or five hundred. A tile opens the thing; its gear opens the share sheet: public or private, the address, who edits, update and unpublish.
- Home warms the publications list in memory. A return swipe shows the cached gallery as one surface. After 20 seconds it refreshes in the background. The first visit to an empty workspace can wait for the list to choose its landing (E3, E14).
- **Who is here now.** Each tile says how many people have the thing open in front of them (owner, 2026-11-30). People, not tabs: an account counts once, a guest once per tab, and a page put behind another does not count. The gallery asks again every 20 seconds while it is in front.
- **A thing opened inside Opal takes the width.** The rail, icons as everywhere, rests at mid-height, in the middle of the gutter beside it (owner, 2026-11-30). With a mouse, the artifact takes the top gutter. The top edge reveals Opal’s bar and the artifact’s title and actions. After about two seconds over the artifact, the rail tucks away too. The left edge brings it back, with Opal's mark and the top gutter (owner, 2026-12-07). Keyboard focus reveals the corresponding controls. Touch devices and the Published gallery keep their controls visible (E3, E16).
- **Up from Published: Everyone.** The world is one scroll up from the gallery, and both stops can be opened from the web rail. After the cursor has been in the world a while (about two seconds), the rail goes off to the left and the window takes its gutter, so the gap on the left matches the right; touching that gap brings the rail back (owner, 2026-12-01), with Opal's mark above it and the top gutter (owner, 2026-12-07). Only with a mouse. One window onto the world where everyone's public things stand ([35-world.md](35-world.md)). Searching is done inside it, and takes you to the thing. Opening a thing from there opens it inside Opal, signed in as the owner, so a shared board is joined and another person's site is used in place.
- **To publish**: on a page that is a website, an HTML file or a text file, Share in the top bar, in sight, not behind More (on a page it is there only where it would work); or ask an assistant, which uses the `publish` tool only when asked. Signed out, Share and Published show one sign-in card: three pages fanning out, "Sign in to publish", one line on what it gives, the button, and "Passkey, new or returning".
- A text or Markdown file is published as a document, read-only, through an assistant. A document people write in together is a site with `kind: "document"`, `together: true` and its text in `document.html`: its published text is written into the shared state once, by the first one in who may edit it, and from then on the shared state is the document. Someone who only reads and comes before that sees the published text, unshared, until it is written.

## What makes it usable

Found by walking each flow as a newcomer on 2026-11-30, after the owner could not find where to sign in.

- **A visitor is shown the way in when signing in would let them edit**: a quiet Sign in in the frame's corner, on a thing whose edits are for named people or anyone signed in. Nobody else is asked.
- **The page in the workspace is the online one.** A page that is a site people are in together shows, once published, the published thing itself, so the owner is on the same board as everyone and not on a private copy beside it.
- **Inside Opal, it is Opal that signs in.** A frame opened in Opal never sends the owner to the network's page: it asks Opal, Opal signs in, and the frame opens again as the owner.
- **A linked copy stays linked.** A session older than a week is swapped for a fresh one whenever Published is read.
- **The tab that linked Opal closes itself.**
- **Escape closes the share sheet and nothing behind it.**
- **Inside Opal the frame's corner is at the top left**, clear of what waits for the owner at the top right.
- **A search that is still out shows it** on the search field, so a slow list is never read as an empty one.
- **The address comes with its code** (owner, 2026-12-03). Pressing Publish shows progress, then the returned address immediately. If publishing fails, the reason stays beside the button for a retry (E16). Under the address in the share sheet is a QR code of it, so a phone opens the thing by its camera. Always dark on white, whatever the theme. Pressing it copies it as a picture. Game-library builds announce completion in their own conversation with Open game. For other assistant publications that sheet opens, so every publish ends with the address and its code in sight.

## As built

- Worker: `apps/cloud/src/network/`. Three objects: `Accounts` (one), `Site` (one per published thing: settings, room, shared state, the per-visitor store) and `Directory` (16 shards). The contract is `NETWORK_ROUTES` in `packages/schema/src/publish.ts`. Immutable packages are in the workspaces bucket under `revisions/`. Older assets remain under `sites/`.
- The frame and the sign-in page are `apps/cloud/frame/`, bundled into `public/_egg` by `scripts/frame.ts` before every dev start and deploy.
- The room keeps Yjs updates as they come and folds them into one past 200. It never holds the document, so waking from hibernation loads nothing.
- Daemon: `apps/daemon/src/publish/`. The session is `networkToken` in the keys file. `networkUrl` names another network than the shared one.
- App: `apps/web/src/views/published/`. The code is `Qr.tsx`; the tool's `published` event on the stream is what opens the sheet.
- `node apps/cloud/scripts/try-network.ts <address>` walks the network end to end against a running worker, with a passkey that lives in the script.
- What is and is not proven: the last row of [12-build-phases.md](12-build-phases.md).
