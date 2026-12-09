# 56 Helper charter

Every helper, Opal included, has the same four parts. Decided by the owner on 2026-12-09: approval rules kept per feature did not scale. One table replaces them. Serves E2, E7, E9, E16.

Each part is plain text the owner writes, under the same four headings for every helper. It is not a set of controls. The owner, 2026-12-09: "those 4 parts should be hardcoded, it can be any instruction in text, not a ui thing", and use cases may still be tied to what the app does. So the app reads the access text into one level per row of the table below and holds the helper to it.

Code: `packages/schema/src/charter.ts` (the rows, kind texts, `charterOf`), `apps/daemon/src/hatchlings/charter-read.ts` (access text to levels), `apps/daemon/src/runs/charter-brief.ts` (what a run is told), `apps/daemon/src/hatchlings/charter-routes.ts` (the owner's edits), `apps/web/src/views/HelperCharter.tsx` (the window).

## The four parts

| Heading | What the text says | Stored |
|---|---|---|
| Responsibility | What is handed to it, and what is not its | `charter.responsibility` |
| Access | What it does on its own, what it asks first, what it never does | `charter.access`, read into `charter.levels` |
| Outcome | What it brings back, how it presents it, how much of the job | `charter.outcome` |
| Initiative | How far past the ask it goes: research, proposing, doing the useful unasked thing, pushing back | `charter.proactive` |

- Up to 1200 characters each. A part not written is its kind's text; Responsibility is the helper's job. Emptying a part puts the kind's back.
- `charter.levels` keeps only rows unlike the kind. An older file's per-row access moves there; its topics, formats and level number fall to the kind's text.

## From words to what the app does

- Saving the access text asks the judge one question per row: on its own, asks first, never, or not said. A row not said, or read below 0.6 sure, keeps its kind's level.
- A level a row does not offer becomes asks (paying is never on its own). Without a judge key, the text is saved, the levels stay, and a toast says it was not read.
- Saving read access clears the older `approval.auto` entries the rows hold, so one place decides.
- Always on a card and the `asking` tool set a row directly. Where the owner wrote their own access text, a line is added to it ("Remove records: on its own."), so the text and the levels agree.
- Under the Access text the window shows what the app holds the helper to: Asks and Never, by row label.

## Access rows

| Row | Levels | Default | Enforced at |
|---|---|---|---|
| Add and change records | do ask never | do | `ops` tool |
| Remove records | do ask never | ask | `ops` tool, cloud proposals |
| Money fields | do ask never | ask | `ops` tool |
| Remove or retype structure | do ask never | ask | the gate |
| Read your apps | do ask never | ask | cloud approval card (`Use X`) |
| Act in your apps | do ask never | ask | cloud approval card (`X: action`) |
| Sign in to sites | ask never | ask | cloud approval card |
| Pay | ask never | ask | cloud approval card (`Pay …`) |
| Message people | ask never | ask | `message_person` |
| Publish | ask never | ask | `publish` |
| Post in the world | ask never | ask | which helper writes ([49-world-posts.md](49-world-posts.md)) |

- Signing in, paying, messaging, publishing and posting never go alone: each is the owner's name or money.
- Never: the tool refuses and the helper tells the owner. Taking over a screen has no row and always asks.
- Do on a cloud row lets that card through without the owner. Per-site, per-contact and per-app Always stays where it was ([30-people-and-contacts.md](30-people-and-contacts.md), [43-app-actions.md](43-app-actions.md)).
- A cloud half's proposals apply alone only when the row is do and either the charter sets it or the older `approval.auto` lets that op through, so a cloud half keeps its file's rules ([09-cloud-halves.md](09-cloud-halves.md)).
- Scope (what it reads, writes and edits) stays in `scope` and in [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md). Access is how, scope is where.

## Kind texts

| Kind | Outcome | Initiative | Levels unlike the rows |
|---|---|---|---|
| Opal (first) | whole job; a sentence or two with a card | offers, researches, pushes back | |
| keeper | records and their page; one step at a time | offers, researches, pushes back | |
| tidier | records tidied; whole job | finishes the unsaid parts | |
| analyst | a page, then the answer only | offers, researches, pushes back | |
| reviewer | what it found, worst first; changes nothing | exactly as asked | records and structure: never |
| grounder | records with sources; whole job | finishes the unsaid parts | |
| researcher | records with sources and a card; whole job | offers, researches, pushes back | |

## How it is used

- **The brief.** Every run gets "Your charter": the four headings with the texts as written, then what the app holds it to (asks first, refuses) and how to offer and push back (the offer tool, ask_user with their way as one option).
- **Opal choosing.** The roster lists each helper's responsibility text after its job, and `helpers` searches it. A helper handed work outside it says so and leaves it to Opal.
- **The bus.** A new helper may carry a charter. Its levels may be no freer than its requester's, row by row; the bus refuses one that is.
- **Merging.** Responsibilities join; each row takes the stricter level; outcome and initiative are the one that stays.
- **Older files.** `approval.auto` of `record.delete`, `money` or `structure` reads as on its own for that row.

## In the helper window

About, above its reach: four headings, Responsibility, Access, Outcome, Initiative, each with its text in one plain box saved when the owner leaves it. Under Access, once the owner has written their own, one quiet line: Asks and Never with the row labels. Nothing else (E16).

`POST /api/hatchlings/:id/charter` takes `{part, text}` and answers `{charter, read}`.
