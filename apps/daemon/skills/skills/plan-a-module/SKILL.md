---
name: plan-a-module
description: How to turn a user's ask into a module of an egg — its collections, pages and first build. Use when the user asks for something new to track, manage or organise.
---

# Plan a module

1. Name the nouns in the ask. Each noun the user will list, count or link becomes a collection. Two to four is typical. One is fine.
2. For each collection pick the title field, then at most six more fields. Prefer `select` over free text when the values repeat, `relation` when the value is another collection's record, `money` with a currency for amounts, `date` for anything scheduled.
3. Decide the overview: the module's one page of kind `home`, carrying its `module`. It opens first when the user picks the module. It answers "what needs me now?" with at most four Stats, one view of the most active collection, and a QuickAdd.
4. One page per collection, each with a `CollectionView` and a `QuickAdd`. Give every view the layouts its data supports (`board` if it has a select, `calendar` if it has a date).
5. Add the module to `egg.json` under `modules`, and set `module` on its collections and pages.
6. Phase one is collections, the overview, and one way to put data in. Everything else — reports, automations, extra views, record pages — goes to `defer` with a cost.

Show the plan on the canvas before building anything new: one `diagram` card with the page tree (`graph TD` with page titles), one short `note` card per module (three to five lines: what it holds), and one `note` titled "Later". Then `ask_user` once.

Ids: `c_<plural noun>`, `f_<name>`, `o_<name>`, `v_<collection>_<purpose>`, `p_<name>`. Lowercase, underscores.
