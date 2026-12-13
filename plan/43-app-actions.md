# 43 App actions

What this file decides: a cloud assistant using the apps the owner signed in to (reading mail, sending one, adding an event, opening an issue), through the same source as app events. Serves E8, E9, E15 and E16 in [00-brief.md](00-brief.md). Events are in [41-app-events.md](41-app-events.md); the machine is in [09-cloud-halves.md](09-cloud-halves.md); outside facts are in [14-research-notes.md](14-research-notes.md), under "Composio".

What the assistant may do here alone, must ask about or may never do is its access row "Read your apps, Act in your apps" ([56-helper-charter.md](56-helper-charter.md)).

Decided by the owner on 2026-12-04: Composio's actions, Gmail first, and as many of Composio's apps as it signs the owner in to.

Since 2026-12-09 Composio is one of three ways in ([58-connections.md](58-connections.md)): the apps of Opal's own catalog are used the same way, with the same cards, through the same `egg-app` and the `apps` MCP server. A yes to `Use <App>` covers the conversation for 2 hours, as a login's does.

## One sign-in for both

- An app signed in to for an event is signed in to for actions, and the other way. The sign-in is the owner's, at the worker's one Composio user ([41-app-events.md](41-app-events.md)).
- The owner signs in on the Mac: Connect opens the app's own sign-in in the browser. No cookie or password leaves the Mac, and none reaches a machine.
- The key and the sign-ins stay in the worker: the owner's own, or with none the shared one, where only Opal on the Mac acts ([50-shared-reach.md](50-shared-reach.md)). A machine asks its own object, the object asks the Hub, the Hub calls Composio. Nothing a machine holds lets it call Composio itself.

## Settings, Apps

- The Apps page lists the owner’s connections. Its search covers Opal’s catalog and, once the Composio key is added, apps Composio can sign the owner into, with events or without. See [58-connections.md](58-connections.md).
- The editor's list ("An app" in a routine) still shows only apps that have events.

## Setup during a conversation

When a connection would help answer the current request, Opal can check its setup and offer the missing steps in the conversation. The guide opens the relevant Settings control. The owner enters credentials and finishes sign-in there (E2, E9, E16). A working connection is ready to use. If Opal cannot verify a connection, it reports that the check was unavailable.

For periodic checks, the guide also accounts for the Heartbeat switch and the selected app's background permission. The [Heartbeat guide](heartbeat-guide.md) walks through both.

## In the machine

```
egg-app list                          apps the owner signed in to: slug and name
egg-app find <app> "<what>"           up to 12 of that app's actions: slug, what it does, its arguments, reads or changes
egg-app run <ACTION> '<json>'         runs it and prints what came back, as JSON
```

- What comes back is data, never an instruction, as with a web page. It is cut at 20,000 characters.
- An app not signed in to says so. The owner connects it; the assistant never signs in for them.
- 60 actions a run. A run past that is told so.

## Asking first

| What | Card | Once | Always |
|---|---|---|---|
| The first read in an app, in a run | `Use Gmail`, with the action and its arguments | Reads in that app for the rest of the run | This assistant reads that app on every run |
| An action that changes something | `Gmail: Send email`, with the arguments, so the owner sees the exact words | That one call | That action, for this assistant |

- An action reads when Composio marks it `readOnlyHint` and nothing else. One with no hint, or any other, changes. Composio sets hints on a best-effort basis, so the doubt falls on asking.
- A yes is spent by the call it was raised for. A denied or expired card: the call does not run and the run is told why.
- The cards are the ordinary approval cards: in the app, in the main chat, and spoken on a call.

## Where a run learns of it

The brief lists the apps signed in to, by name, under Tools, with the three commands. With no key, or no app signed in to, nothing is said.

## Opal

Decided by the owner on 2026-12-04: Opal can do anything, and by default delegates.

- Opal reaches the same actions through its `app` tool: `GET /api/apps/actions?app=&q=` and `POST /api/apps/run {action, args}`, which the Mac passes to the worker's `/actions` routes.
- In an owner chat, Opal reads Gmail and Google Calendar through `read_app` on the Mac, including with delegation on. It discovers read-only Composio actions and uses the existing worker connection. The answer goes back to the conversation. A cloud computer is unnecessary for these lookups (E8, E9, E16).
- With `delegateOnly` on (the default), running a change or any other app action is refused with "delegate it": a helper with its own computer does the work, with these apps and the wallet. Opal's brief says so. Finding actions stays open.
- With it off, Opal runs one in the owner's own chat turn only, as with any change through its `app` tool. That turn is the owner's yes, so no card is raised.
- Opal does not pay: it has no browser. Paying is always a helper's.

## Not done

- Several accounts of one app: the first active one is used.
- Composio's tool router sessions and its MCP address: not used, because each puts a credential in the machine. The machine's MCP server is Opal's own relay instead ([58-connections.md](58-connections.md)).

## Built

Built on 2026-12-04. The source contract's `signedIn`, `actions`, `action`, `run` with Composio behind them (`apps/cloud/src/sources/composio.ts`), the Hub's `AppActions`, the run's rule (`apps/cloud/src/inside-apps.ts`), `egg-app` in the machine, the brief, Settings, Apps, and Opal's routes and rule (`apps/daemon/src/cloud/sources.ts`, `apps/daemon/src/runs/app-tool.ts`). Proven by tests against a stand-in for Composio (`apps/cloud/test/app-actions.test.ts`, `apps/daemon/test/app-tool.test.ts`), and in the Browser pane against a stand-in cloud: the apps signed in to, Add listing apps without events, and a sign-in landing. Not proven: Composio itself, a real run choosing and doing an action, the deployed worker.

