# 02 Data model

What this file decides: how a workspace stores a data structure that keeps changing. Serves E4 and E5 in [00-brief.md](00-brief.md). How the definition is versioned is in [11-git-and-history.md](11-git-and-history.md).

## The idea

Split what the app is from what the app holds.

- **The definition** says which collections and fields exist. It is small text files.
- **The data** is records stored as JSON, keyed by stable field ids.

Changing the structure means editing the definition. The stored records are not migrated. This is what makes the structure cheap to change and safe to revert.

## Definition: a collection

`definition/collections/c_orders.json`

```json
{
  "id": "c_orders",
  "name": "Orders",
  "icon": "box",
  "title": "f_name",
  "fields": [
    { "id": "f_name",   "name": "Order",  "type": "text" },
    { "id": "f_status", "name": "Status", "type": "select",
      "options": [{ "id": "o_open", "name": "Open" }, { "id": "o_done", "name": "Done" }] },
    { "id": "f_due",    "name": "Due",    "type": "date" },
    { "id": "f_total",  "name": "Total",  "type": "money", "currency": "SGD" },
    { "id": "f_client", "name": "Client", "type": "relation", "to": "c_clients" }
  ]
}
```

- Ids are stable and never reused. Names are free to change.
- Field types match the Field family in [04-ui-library.md](04-ui-library.md).
- Select options have ids too, so renaming an option touches no record.
- A field may carry how it looks: `unit` (`"kg"`), `decimals` (0 to 6) and `input` (how it is entered). None changes what is stored ([27-room-to-work.md](27-room-to-work.md)).

## Data: SQLite tables

| Table | Holds |
|---|---|
| `records` | `id`, `collection`, `data` (JSON keyed by field id), `body` (JSON blocks), timestamps, `created_by`, `deleted_at` |
| `links` | Relations: `from_id`, `field`, `to_id`, `position`. Queried in both directions |
| `journal` | Every data change: `seq`, `batch`, `at`, `actor`, `run`, `kind`, `target`, `before`, `after`, `definition_commit` |
| `search` | Full-text index of every place search can open (below), plus a vector table for meaning search |
| `indexed` | What search has read and when it last changed: a website file, a kept file, an embed as last shown |
| `files` | Attachment index. The files themselves live in `files/` |
| `usage` | Light counters for the growth review |
| `pins`, `visits` | What is pinned to the rail and by whom, and how often each page is opened per day ([03-pages-and-views.md](03-pages-and-views.md)) |
| `growth` | Growth records and user feedback |
| `proposals` | Changes waiting for approval, from local or cloud assistants |
| `runs` | Assistant runs: status, times, resulting commit |

Rules:
- Deleting is soft. `deleted_at` is set and the record can be restored.
- Indexes on fields used by saved views are created by the daemon from the definition. They can always be dropped and rebuilt.
- A record can have a `body`: a block tree, so every record opens as a page.

## Ops: the one way to change data

All data changes go through one daemon endpoint as a batch of ops. The app, assistants and the cloud inbox use the same one.

```ts
POST /ops
{ actor, run?, reason?, ops: [
  { op: "record.create", collection, id?, data },
  { op: "record.update", id, set: { f_status: "o_done" } },
  { op: "record.delete", id },
  { op: "record.restore", id },
  { op: "link.set", from, field, to: [...] },
  { op: "file.attach", record, field, file }
]}
```

- A batch is atomic. It all applies or none of it does.
- Each op is validated against the definition: the collection exists, the field exists, the value fits the type.
- Each batch is written to the journal with before and after values. Undo reverses a batch.
- An assistant's batch is limited to the collections and fields in its scope ([06-hatchlings-and-bus.md](06-hatchlings-and-bus.md)).

### Records for a collection still being built

A run that builds a new collection and is told something to keep in it ("I was born in York") cannot write it yet: the collection is not in the workspace until the run's change lands. The ops are checked against the definition in the run's folder and kept (`landdata:<run>` in meta). They go in the moment the change lands, before the run's reply is shown, or when the owner accepts it later if it was held or clashed. One that then fails is said, never dropped. On 2026-11-30 everything a user said about themselves to two builds was lost before this.

## Queries

Views and assistants read through a query spec. The daemon compiles it to SQL. Nobody outside the daemon writes SQL.

```json
{ "collection": "c_orders",
  "filter": { "all": [{ "field": "f_status", "is": "o_open" }] },
  "sort": [{ "field": "f_due", "dir": "asc" }],
  "group": "f_client",
  "aggregate": { "fn": "sum", "field": "f_total" },
  "limit": 200 }
```

Because a query is data, the checker can verify it: every field named exists and has a type that supports the operation.

## Changing the structure

| Change | What happens to data |
|---|---|
| Add a field | Nothing. Old records have no value for it |
| Rename a field or option | Nothing. Ids did not change |
| Remove a field | Values stay in the records, hidden. Reverting restores them |
| Change a field's type | Values are converted when read. A value that cannot convert is kept as it was and marked as needing attention. Nothing is dropped |
| Text to select | The distinct values become options. A migration rewrites the values to option ids |
| Select to relation | The options become records in a new collection. A migration links them |
| Split a field, merge collections | A migration, after a database snapshot |

The first four need no migration. The rest are migration files in the definition, applied once by the daemon. Every one of them is shown to the user as a preview before it runs.

## Formulas and sheets

- A `formula` field computes from other fields in the same record, in a small expression language. No code.
- A sheet-like view is a table view with formula fields and summary rows. A free-form `sheet` block, where any cell can hold anything, comes later ([12-build-phases.md](12-build-phases.md)).

## Search

One search covers pages, records, websites, files, assistants and actions. It powers the search palette in [03-pages-and-views.md](03-pages-and-views.md) and the page tool `find`.

**It reads inside everything, by structure** (the owner, 2026-12-04). Nothing is crawled and no model reads anything: each thing is indexed as it is written, from its own shape, so the index is exact, free and never behind. One row is one place a hit can open.

| What | Read when | A row for |
|---|---|---|
| Page | The definition reloads | The page, then each tab, fold, section, slide, heading, paragraph, point and fact on it. The texts come from the block schemas, so a new block is found the day it is defined (`placesOf`) |
| Record | It is written | The record with its fields and notes, then each place in its design ([29-delivered-records.md](29-delivered-records.md)) |
| Website (`sites/`) | The definition reloads, files that changed only | Each HTML file, cut at its headings |
| Embed with inline HTML | The definition reloads | Its headings and text |
| What a script writes | The page is shown | The bridge tells the app the page's title, headings and every word on it; that replaces what was read from the file until the file changes. A page built by script that nobody has opened is read once in Chrome behind the scenes |
| Kept file | A moment after it is kept | Its text: PDF, Word, slides, sheets, HTML, Markdown, plain text. A picture, film or sound has none and is left out |

- Each row keeps where it is (`home`, `place`) and the way to it (`crumb`: Guide › Training › Warm-up). A hit opens the page, record or website at that place ([03-pages-and-views.md](03-pages-and-views.md)).
- A file is opened where it is shown: a File block on a page, else a record that holds it, else by itself.
- At most two places of one thing are listed, so a long page or file never fills the results.
- The index is rebuilt from what it indexes. When its shape changes (`INDEX_VERSION`), each workspace rebuilds once on opening.

It is hybrid:
- **Keyword.** SQLite's full-text index. From the start of a word first, then letters anywhere in one.
- **Meaning.** A small embedding model runs locally in the daemon. Vectors are stored in SQLite with the sqlite-vec extension. Nothing is sent to a provider. Not built yet.
- The two result lists are merged by rank.

Keyword search works alone if the embedding model is not installed.

**Looking deeper** (the owner, 2026-12-04). When the words find nothing, or not the thing, the palette offers one more step, asked for by hand. A small model (the reader, [05-agent-runtime.md](05-agent-runtime.md)) is given what was typed and a numbered list of every place in the workspace, names and ways only, no body text, at most 700 lines. It answers with numbers from that list and up to six other words to look for, so it can only point at places that exist. Opal lists the places picked, then what those words find by keyword.
- It is nobody: not Opal, not a helper. No run, no conversation, no memory, no tools. Its cost is in the ledger as a check ([21-usage.md](21-usage.md)).
- It never runs unasked, and the index itself stays without a model. No agent, a failure or an answer that cannot be read: nothing more is listed.

Code: `apps/daemon/src/data/search*.ts` (`search-ask.ts` looks deeper), `read-rendered.ts`; `packages/blocks/src/defs/places.ts`; `packages/schema/src/search.ts`.
