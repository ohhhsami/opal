---
name: write-a-migration
description: How to change stored values safely when the structure of a collection changes — splitting or merging fields, turning text into options, options into a collection. Use when a change needs existing records rewritten.
---

# Write a migration

Most structure changes need no migration: adding a field, renaming a field or option, hiding a field, changing a type (values convert when read).

A migration is needed when existing values must be rewritten. Write one file `migrations/<nnnn>-<slug>.json` and make the matching change to the collection in the same run. It waits for the user's approval, then the daemon snapshots the database and applies it once.

```json
{ "id": "0003-split-contact", "why": "First and last names are needed separately",
  "migration": { "kind": "split", "collection": "c_clients", "from": "f_contact", "into": ["f_first", "f_last"], "separator": " " } }
```

Kinds:

- `split`: `from`, `into` (new text field ids, which you add to the collection), `separator`. Mark `from` as `"hidden": true`. Never delete it.
- `merge`: `from` (field ids), `into` (one new text field), `joiner`. Hide the sources.
- `text-to-select`: `field`, `options` (`[{id,name}]`, one per distinct value). Change the field's type to `select` with the same options.
- `select-to-relation`: `field`, `to` (a new collection you add), `title` (its title field), `records` (`[{option, record, name}]`).

Old values stay in the records, hidden, so undo restores them. Replace the old field in every view's `fields` list with the new ones.
