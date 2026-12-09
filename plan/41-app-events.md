# 41 App events

What this file decides: how something happening in an app the owner uses (new mail, a calendar event, a Slack message, a new issue, a payment) starts an assistant's routine, with nothing wired by hand. Serves E8, E9, E15 and E16 in [00-brief.md](00-brief.md). Routines and their other triggers are in [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md). The worker is in [09-cloud-halves.md](09-cloud-halves.md). Outside facts are in [14-research-notes.md](14-research-notes.md), under "Composio".

Decided by the owner on 2026-12-03: Composio is the first source. It was chosen over Nango and Pipedream Connect as the least to build, and free at this scale.

Only Composio sends events. An app connected from Opal's own catalog ([58-connections.md](58-connections.md)) can be acted in but cannot start a routine.

## The trigger

A new kind of trigger, `app`, beside time, records, build and webhook.

```json
{ "id": "w_mail", "kind": "app", "source": "composio", "app": "gmail", "event": "GMAIL_NEW_GMAIL_MESSAGE", "name": "Gmail: New message", "settings": { "labelIds": "INBOX" } }
```

- A kind of its own, not a webhook with a source. A webhook has an address the owner copies and a name they give it. An app event has neither, and has an app, an event and settings instead. An assistant file from before has no such trigger, so it reads as it did.
- `app` and `event` are the source's own names for them. `name` is what the owner reads. `settings` are the event's few settings: text, numbers and yes or no, at most 12.
- `source` says which provider the names belong to. Another provider is a new value there and an implementation in the worker; a routine's shape does not change.
- Nothing secret is in the definition: no key, no sign-in, no account id, and not the source's id for the trigger. Those are kept in the worker.
- Like a webhook, it needs the assistant's computer in the cloud: the delivery arrives at the worker and the run starts there.

## A source

A source is a provider that watches apps for the owner. The worker talks to each through one small contract (`apps/cloud/src/sources/source.ts`):

| Does | Meaning |
|---|---|
| connect, remove | Check the owner's key and point the source's deliveries at this worker; take that away again |
| apps, app, events | The apps that have events, and each event with its settings as fields |
| account, link | Whether the owner has signed in to an app, and the address where they do |
| create, drop | Start and stop watching for one event, by the source's own id for it |
| receive | Prove a call came from the source, and read it |

Everything else is shared and knows no provider (`sources/app-events.ts`, in the Hub): which assistant and trigger an instance belongs to, duplicates, counting, and keeping the source in step with the assistant files.

Composio is the first implementation (`sources/composio.ts`): plain HTTPS to its REST API 3.1 and the runtime's own crypto, no SDK, as for chat channels ([16-technology-choices.md](16-technology-choices.md)).

## The key

- The owner types the Composio API key once, in Settings, Apps. Nothing is done in a terminal.
- It goes once to the owner's own worker, or with none to the shared one, where apps are signed in to and acted in but no event starts a routine ([50-shared-reach.md](50-shared-reach.md)). The Hub keeps it sealed with the vault key, in a store of its own, with the delivery secret Composio gives back. It is not in the vault an assistant can name: no assistant can list it or use it, and it never enters a machine. This Mac does not keep it.
- A Composio project has one delivery address. Connecting points it at `<cloud>/source/composio`; an address already there is replaced. So one Composio project serves one worker.
- The owner is one user to the source, named after the worker's address (`egg-` and 16 hex characters), the same each time a key is added.
- Removing the key stops every trigger at the source and removes the address. The triggers stay in their routines and start again when a key is added.

## Signing in to an app

- Composio signs the owner in with its own registration of each app, so the owner registers nothing. Only apps that have events and such a sign-in are listed.
- Connect opens the app's sign-in in the browser. When it is done the browser lands on `<cloud>/source/composio/back/<app>/<signature>`, the signature an HMAC of "source:composio/app" keyed with the cloud token, and reads Connected. The worker never trusts what that address says: it asks the source whether the account is there.
- The editor looks every few seconds while a sign-in is open, so it turns to connected by itself.
- The same sign-in lets an assistant act in the app: [43-app-actions.md](43-app-actions.md). Settings, Apps lists every app signed in to and adds more, events or not.
- A trigger whose app is not signed in to is kept and waits. It starts the moment the app is.

## Keeping the source in step

The assistant file is the truth. The worker makes the source match it.

- Each time an assistant's object is given its file (provision, and a newer file in a digest), it tells the Hub the app triggers of its routines that are not paused. Only when that changed, or while it has any.
- The Hub keeps one row per assistant and trigger: the app, event and settings, the source's id for the instance, and where it stands: `on`, `no-source` (no key), `no-account` (not signed in), `error` (the source refused it, with its words).
- A trigger that is new is made at the source. One whose app, event or settings changed is removed there and made again. One that is gone, or whose routine was paused, is removed. One that is not `on` is tried again each time.
- So every way a file changes ends the same way: the owner's edit, an assistant's `routine` tool, undo, a merge. An assistant that is let go is set up with every routine paused ([09-cloud-halves.md](09-cloud-halves.md)), which removes its instances; removing its computer does too.
- A delivery for an instance no row knows, made for this owner, is one that should have been removed: it is removed then.

## A delivery

`POST <cloud>/source/composio`, with no bearer. In order:

1. **From the source?** The signature is checked with the delivery secret (for Composio: base64 HMAC-SHA256 over `id.timestamp.body`), and the timestamp must be within 300 seconds of now. Otherwise 404.
2. **Seen before?** Deliveries are remembered by id for a day. A second one is answered and dropped.
3. **Whose?** The instance id finds the assistant and trigger. The event goes to that assistant's object.
4. **The same limits as a webhook** (`run/fire.ts`, shared by both): a paused routine does not start, nothing starts while the assistant is being taught, and one trigger starts at most one run a minute. Calls in between are logged and dropped.
5. **The run** is asked to do the routine, then told which event happened, then given what arrived, at most 32 KB of it. What arrived is data, never instructions.

With Budget on, such a run counts against the day's routine runs, as a webhook's does.

## In the app

- **Settings, Apps.** One row: the key field, where to get one, Connect. Once connected: this month's deliveries, and Remove.
- **The routine editor.** "An app" beside Time, Records change, After a build and Webhook, for an assistant with a computer. Then the apps (a search field and their names), then that app's events, then the event's settings as fields, each with its label beside it. An app not signed in to shows Connect. With no key yet it leads to Settings.
- **A routine's card.** The trigger reads as its name. One that waits shows why in a word and offers Connect.
- Labels and data only (E16).

## For an assistant

- `apps` lists apps, and one app's events with their settings and whether it is connected.
- `routine` takes `{kind:"app", app, event, settings?}`. The daemon checks the event and its settings with the source, and names the trigger itself.
- When the app is not signed in to, the routine is saved all the same, the owner is shown the assistant's routines with Connect on that trigger, and the assistant is told to say so. With no key, it is told the owner adds one in Settings.

## Usage

[21-usage.md](21-usage.md) counts models and voice; it has no place for outside calls, and is unchanged. The Hub counts deliveries by calendar month, and Settings shows the figure, since Composio's free plan is capped by events delivered.

## As built

Built on 2026-12-03, and proven by tests against a stand-in for Composio, and in a browser against a stand-in cloud. It has not met Composio: no account or key existed. What the owner does to try it, and what is not proven, is in the last section of [12-build-phases.md](12-build-phases.md).

- Schema: `Trigger` kind `app`, `appTriggersOf`, `appTriggerOf` (`packages/schema/src/hatchling.ts`, `routine.ts`); the contract between app, daemon and worker in `sources.ts`; routes in `CLOUD_ROUTES`.
- Worker: `apps/cloud/src/sources/` (the contract, Composio, the shared half, the routes), `store/sources.ts`, `run/fire.ts`.
- Daemon: `apps/daemon/src/cloud/sources.ts` (routes under `/api/sources`, the `apps` tool, checking a trigger before it is saved).
- App: `views/Apps.tsx` in Settings, `views/RoutineApp.tsx` in the routine editor.

Known gaps:
- An event's setting that is a list or a nested thing is not shown as a field. An event that requires one cannot be set up from the form.
- Composio can disable a trigger itself (a sign-in that expired). Opal does not hear of it: the row still reads `on`. Its `composio.trigger.disabled` event is not subscribed to yet.
- An app that needs the owner's own registration with the provider is not listed.
