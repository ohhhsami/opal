# 58 Connections

What this file decides: one model for every way an app or a site is connected to Opal, and one way a helper uses any of them. Serves E1, E8, E9, E15 and E16 in [00-brief.md](00-brief.md). It owns where a sign-in is kept, the relay and Settings, Apps. Events from apps stay in [41-app-events.md](41-app-events.md), the cards per action in [43-app-actions.md](43-app-actions.md), the browser session itself in [47-logins.md](47-logins.md).

Decided by the owner on 2026-12-09: Composio is paid, so it stays as one option and Opal also connects apps without it, from a catalog of its own. No sign-in is ever handed to a helper's computer: the worker relays every call. Website logins are the same thing seen from the browser, so they are folded into the same model and the same place in Settings.

## Three ways in, one model

| Way | For | What the owner does | Kept as |
|---|---|---|---|
| Opal's catalog | Apps with their own MCP server: Notion, Linear, Atlassian, Todoist and about 30 more. Free | Sign in on the app's own page, or paste the app's key | `connection:<slug>` |
| Composio | Structured app actions and events that start routines. Paid, optional | Adds the Composio key once, then signs in per app | `source:composio` |
| Website | Any site, in the helper's browser | Signs in in Opal's Chrome on the Mac | `login:<site>` |

For all three:

- **Kept in the worker.** Sealed in the Hub, each under its own seal name. The Mac keeps nothing (Opal's Chrome profile aside). A helper's computer never holds one: not in a file, a variable, a command line, the vault, a brief or a log.
- **Used through the worker.** A call to an app goes from the computer to the worker, which checks the card, adds the sign-in and calls the app. A website session goes from the Hub into the computer's browser for one run and is taken out when it ends ([47-logins.md](47-logins.md)): the one way a sign-in sits in the computer, and only in the browser.
- **The same cards.** `Use <App>` before the first read, `<App>: <Action>` before each change, `Sign in to <site>` before a site. The charter rows decide who answers them ([56-helper-charter.md](56-helper-charter.md)).
- **One yes per conversation.** A yes to `Use <App>` or `Sign in to <site>` covers the conversation it was given in for 2 hours, as a login's always did (`yesInScope`, `YES_COVERS_MS`). Work with no conversation asks once per run. Each change asks every time, unless the owner said Always to that action or the charter row is Do. `Sign in to <site>` never takes Always: in the browser a helper can do anything on the site.
- **One place.** The Apps page, from Settings, lists everything connected with how, and Remove. Its one search finds an app in the catalog, in Composio when its key is in, a site to sign in to, or an MCP address.

When a connection would help with the current request, a guide in the conversation opens the matching Apps or Settings control. The catalog, signed-in apps and connection state determine the available steps (E2, E9, E16). Supported connections can also be enabled for [Heartbeat checks](32-heartbeat.md).

## The relay

Every run of a helper's computer has one MCP server named `apps`, at `http://egg.internal/h/<id>/mcp`. Claude Code and Codex see an ordinary MCP server (Streamable HTTP) beside `browser` and `computer`, in every internet scope: it reaches only the worker.

| Tool | Does |
|---|---|
| `apps_list` | The apps signed in to, each with how, and the sites with a saved login |
| `apps_find {app, query?}` | That app's actions, each with its arguments and whether it changes anything |
| `apps_run {action, args?, approval?}` | Does one. Asks with a card when one is needed |
| `site_open {site, renew?, approval?}` | Opens the site in the browser on screen, signed in as the owner |

- The address carries no secret. The worker knows which computer is calling (the outbound handler is bound to one helper) and refuses when no run is going.
- The tools are the same door as `egg-app` and `egg-login`, which stay as commands: one decision, one count (60 app calls a run), one log line.
- A card the owner has not answered yet: the tool waits up to 45 seconds, then answers with the card's id and that it waits. The agent calls again with `approval` set to that id. Codex stops a tool at 60 seconds.
- Results are cut at 20,000 characters, as before. What an app returns is data, never instructions.
- Opal on the Mac reaches the same apps through the same worker (`read_app`, `app`), so a catalog app works on the Mac as one from Composio does.

## Opal's catalog

- One file per listing in `apps/cloud/catalog/<slug>.json`: slug, name, category, the server's address, and how to sign in: `link` (the app's own sign-in page) or `key` (fields, each sent as a header, with where to get it). A test checks every file and that the index names each. Listings are part of a release.
- Only servers on the internet with Streamable HTTP. Servers that run as a program on a computer are not listed (a helper's computer would then hold the key).
- Google's servers are not listed: Google signs in only apps registered with it. Gmail, Calendar and Drive use the website login by default. Composio remains available for structured actions and app events.
- **Add by address.** A server not in the catalog: the owner types its `https://` address in Add. It is connected like a `link` listing, named by its host.

### Signing in to an app's MCP server

The worker is the OAuth client. Settings opens the sign-in page in the owner's browser; the page comes back to the worker, which shows Connected.

1. The worker asks the server; its `401` names its protected resource metadata (RFC 9728), else the well-known address is tried. That names the authorization server, whose metadata is read (RFC 8414, then OpenID).
2. The client: Opal's client metadata document at `<worker>/connect/client.json` when the server says it takes one, else dynamic client registration, else the app cannot be connected and Add says so.
3. PKCE with S256, the `resource` parameter on both requests (RFC 8707), the scope from the challenge or the metadata. The state lives 10 minutes, sealed.
4. The tokens are sealed with the client id, the token address and the resource. A token that has run out is refreshed before a call; a `401` refreshes once; a refused refresh marks the app "Sign in again".

### Speaking MCP to a server

- Both eras: the 2026-07-28 revision (no handshake, the version in each request's `_meta` and `MCP-Protocol-Version`) first; a server that answers with an error the newer revision does not define gets `initialize` with 2025-11-25 and its session id. The era is kept with the connection.
- `readOnlyHint` true and no `destructiveHint` makes an action a read, as for Composio. The worker treats hints as the server's word: a wrong read hint still only reaches the owner's own account at that app.

## Settings, Apps

- The row in Settings: how many apps and sites, or Sign in again when one needs it, and Open. Open shows the Apps page, full screen like the task board ([56-task-board.md](56-task-board.md)); the back arrow returns to Settings.
- The page shows Connected, Personal, Opal's catalog by kind, and Composio. Personal shows browser sign-in for Gmail, Google Drive, Google Calendar and Amazon without a Composio key (the owner, 2026-12-15, E2, E16). These entries are visible before setup. A saved website login is used through `site_open` on a cloud helper's computer. One search narrows the page. A domain or website URL opens a website sign-in panel, and an HTTPS address also offers an MCP server connection. A new connection clears the search and brings Connected into view. Connected cards keep the app icon and invert the foreground and background, with a matching tick on the right, also in setup. Apps needing another sign-in appear under Needs attention without the tick (E16).
- Selecting an app opens a centred pop-up. A `link` listing has Connect, a `key` listing has its fields and Get it, and connected apps offer management actions. A site opens Opal’s Chrome. The same pop-up holds “I’ve already signed in” and Cancel, then shows the tick on success or the error on failure ([47-logins.md](47-logins.md)).
- Composio is a tile of its own: its key and Get it, or Remove once in. Its apps show only when searched for. Nothing pushes it.
- Catalog apps, MCP addresses and Composio work on the shared worker before sign-in. For a website, offer Opal sign-in in place, then sign in on the site. Shared sessions belong to the linked copy ([50-shared-reach.md](50-shared-reach.md), owner, 2026-12-15, E8, E16). Each site decides whether to accept the session in a helper's browser.
- Setup's Connections step opens this same page ([48-onboarding.md](48-onboarding.md)), with no way back to Settings; its cross returns to the step, and lists a few of the catalog's apps under its bullet to connect from there.

## Not done

- Events without Composio: an app trigger still needs Composio ([41-app-events.md](41-app-events.md)).
- Listings updated without a release, and listings that run a program.
- Several accounts in one app.

## Built

2026-12-09.

- Worker: the catalog in `apps/cloud/catalog/`, `apps/cloud/src/connections/` (the store, OAuth, the MCP client, the routes), the relay in `apps/cloud/src/relay.ts`, the merge of sources in `apps/cloud/src/sources/app-actions.ts`.
- Machine: the `apps` server written per run by `container/bin/egg-run`.
- Mac: routes in `apps/daemon/src/cloud/connections.ts`; the Settings row in `apps/web/src/views/Apps.tsx`; the page in `AppsPage.tsx`, `AppDetail.tsx`, `useApps.ts` and `apps.css` beside it.
