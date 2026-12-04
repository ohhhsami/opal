---
name: plan-a-module
description: How to turn a user's ask into a module of a workspace — its collections, pages and first build. Use when the user asks for something new to track, manage or organise.
---

# Plan a module

1. Name the nouns in the ask. Each noun the user will list, count or link becomes a collection. Two to four is typical. One is fine.
2. For each collection pick the title field, then at most six more fields. Prefer `select` over free text when the values repeat, `relation` when the value is another collection's record, `money` with a currency for amounts, `date` for anything scheduled.
3. Sketch the overview and the module's destinations as a compact ASCII wireframe before selecting blocks. The overview is the module's one page of kind `home`, carrying its `module`; its title is `[Module] overview`. It opens first when the user picks the module. Start from what the user needs to notice and do, then choose the right summaries, actions and records. Stats, a collection view and QuickAdd are options, not a recipe.
4. Give each primary feature a named page in the module's navigation. Do not bury distinct workflows in Tabs. Use a collection page only when records need browsing or editing, then choose a layout that suits the records; offer other layouts only when useful. Give every view the layouts its data supports (`board` if it has a select, `calendar` if it has a date). Binary tasks need a visible checkbox or done action in the list itself.
5. Add the module to `egg.json` under `modules`, and set `module` on its collections and pages.
6. Phase one is collections, the overview, and one way to put data in. Everything else — reports, automations, extra views, record pages — goes to `defer` with a cost.

Show the plan on the canvas before building anything new: one `diagram` card with the page tree (`graph TD` with page titles), one short `note` card per module (three to five lines: what it holds and its ASCII wireframe), and one `note` titled "Later". Include the overview's wireframe before its component choices. Then `ask_user` once.

Ids: `c_<plural noun>`, `f_<name>`, `o_<name>`, `v_<collection>_<purpose>`, `p_<name>`. Lowercase, underscores.
