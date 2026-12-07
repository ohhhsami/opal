# 03 Pages and views

What this file decides: the format generated UI is written in, how the same data changes presentation, and how navigation works. Serves E3 and E5 in [00-brief.md](00-brief.md). The blocks themselves are in [04-ui-library.md](04-ui-library.md). The data they bind to is in [02-data-model.md](02-data-model.md).

## The format: A2UI 1.0 with Opal's own catalogue

Opal does not invent a UI format. It uses A2UI 1.0, an open specification for interfaces declared by an AI agent, released in November 2026. Opal supplies its own closed catalogue of components, so an assistant can use Opal's blocks and nothing else.

What A2UI gives:
- **A flat list of components**, each with an id, that refer to their children by id. A change to one component is a small patch, which suits both streaming and version control.
- **Data kept apart from layout.** Components bind to paths in a data model. They never contain the data.
- **A closed catalogue.** A surface names one catalogue, and only its components are valid.
- **No styling from the A2UI stream.** Version 1.0 removed theme properties from the agent's side. The separate `Embed` block is an explicit E11 escape hatch for requested custom sites and visuals; it is free of the page rules (any size, the open web), sandboxed, and described in [04-ui-library.md](04-ui-library.md).
- **Streaming.** Components can arrive one at a time and refer to ids that arrive later.
- **Standard error codes** to feed back to the model.

What Opal adds on top:
- Named queries that fill the data model from the local database.
- Extra checker rules against over-explaining ([04-ui-library.md](04-ui-library.md)).
- Structural editing by the user. A2UI covers editing values, not rearranging components.

Follow the specification at a2ui.org for exact syntax. The examples below match version 1.0 as read on 2026-11-24.

## A page

`definition/pages/p_orders.json`

```json
{
  "id": "p_orders",
  "title": "Orders",
  "icon": "box",
  "parent": "p_sales",
  "module": "sales",
  "order": "a3",
  "kind": "page",
  "data": {
    "open":    { "collection": "c_orders", "aggregate": { "fn": "count" },
                 "filter": { "all": [{ "field": "f_status", "is": "o_open" }] } },
    "dueWeek": { "collection": "c_orders", "aggregate": { "fn": "count" },
                 "filter": { "all": [{ "field": "f_due", "within": "this-week" }] } }
  },
  "components": [
    { "id": "root",   "component": "Page", "children": ["stats", "orders", "add"] },
    { "id": "stats",  "component": "StatRow", "children": ["s_open", "s_due"] },
    { "id": "s_open", "component": "Stat", "label": "Open",          "value": { "@path": "/data/open" } },
    { "id": "s_due",  "component": "Stat", "label": "Due this week", "value": { "@path": "/data/dueWeek" } },
    { "id": "orders", "component": "CollectionView", "view": "v_orders_main" },
    { "id": "add",    "component": "QuickAdd", "collection": "c_orders", "fields": ["f_name", "f_due"] }
  ]
}
```

- `components` is A2UI: a flat list, one component with the id `root`, children by id, bindings as `{"@path": ...}`.
- `data` is Opal's addition: named queries in the query format of [02-data-model.md](02-data-model.md).
- The rest (`title`, `parent`, `order`, `kind`, `module`) is Opal's page metadata.

## How a page renders

1. The app creates an A2UI surface with Opal's catalogue id.
2. The daemon runs each query in `data` and the app writes the results into the surface's data model under `/data/<name>`.
3. The app sends the stored `components` to the renderer. The renderer is Opal's own (`packages/blocks`): it keeps A2UI's four messages, the flat component list and `@path` bindings, and draws Opal's blocks.
4. When records change, the affected queries re-run and only the data model updates. The components are untouched.

The same messages are used live on the stage. When the drawer places a card, it streams A2UI messages for a small surface. A card and a page are the same thing at different sizes, which is why a card can be promoted into the app ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)).

## Editing in place

The user edits the same format the assistant writes.

- **Values.** A field component binds two-way to a path for one record's field. A2UI writes the change to the data model at once, and the app turns it into a data op.
- **Text.** Click any text to edit it. The new text replaces that component's property.
- **Structure.** Type `/` to insert a block, drag to reorder, or use a block's menu: turn into, duplicate, delete, ask an assistant. Each is a patch to the component list by id.
- **Where a dragged block lands.** The edge of the block under the pointer decides, and a line is drawn where the block will go before it is dropped. Top or bottom edge: above or below. Left or right edge: beside. Two small blocks (link cards, buttons, stats) put beside each other make a line, a `Columns` with `ratio: "fit"` where each keeps its own width; anything wider makes columns that share the width. A block's menu switches its row between the two. Above or below a block in a line means above or below the whole line; in columns it stacks inside that column. A row or stack left with one block is removed. A row is full at four. In a row a block's handle sits above it and the row's own is on the left. Dragging over a fold's dot shows that fold.
- Which properties are editable is declared by each block's schema.

A user edit and an assistant edit produce the same change to the same file. The user's goes straight to the main tree. The assistant's goes through the gate ([11-git-and-history.md](11-git-and-history.md)).

## Actions

Behaviour is declared, never coded. A button's action names a function from Opal's catalogue: open a page, create a record, set a field, run an assistant. The catalogue lists every function, and the checker rejects any other.

Form validation uses A2UI checks: a condition and a message on an input. A submit button with failing checks is disabled.

## Views: one collection, many presentations

A view is a saved way of looking at a collection. It is Opal's own small format, referenced by a `CollectionView` component.

`definition/views/v_orders_main.json`

```json
{
  "id": "v_orders_main",
  "collection": "c_orders",
  "layout": "table",
  "fields": ["f_name", "f_status", "f_due", "f_total"],
  "filter": null,
  "sort": [{ "field": "f_due", "dir": "asc" }],
  "layouts": {
    "board":    { "groupBy": "f_status" },
    "calendar": { "date": "f_due" },
    "cards":    { "title": "f_name", "cover": null }
  }
}
```

Switching presentation changes only `layout`. The data is untouched, and each layout's settings are remembered.

**Which way.** Things planned on days (a schedule, sessions, bookings, a meal plan) are a calendar, a week for a weekly plan. Things that move through stages are a board, spans of days a timeline, things with a picture cards or a gallery, a log read back or compared a table, a list or a chart. The brief gives the assistant these. The assistant sketches the page in a compact ASCII wireframe before choosing blocks: what deserves attention first, what is an action, what is a summary, and how the parts fit the panel. It then maps each part to the closest Opal blocks. This is a design step, not a layout template: the blocks and existing dashboard examples do not decide the composition for it.

**One way by default.** Any view can be drawn in any layout, but a `CollectionView` shows only the layout its view names, with no switcher. A switcher appears when the block names other layouts in `offer` (at most three), and shows those and the current one, never all eight. An assistant sets `offer` only when the user asks to switch, or the module's work needs a second way to see the same records. The older `switcher` flag is accepted and does nothing.

| Layout | Needs |
|---|---|
| table, list | Nothing |
| cards, gallery | Nothing. The cover is the first image field unless the view names another, or none |
| board | A select or relation field to group by |
| calendar | A date field. `span` is `month` or `week`: the calendar switches between them itself and the view keeps the last one |
| timeline | A date range, or two date fields |
| chart | A number to measure or a count, and a field to group by |

When an offered layout's need is not met, the switcher still shows it, with a one-click fix: "Calendar needs a date. Add a date field?" The fix is an ordinary definition change.

## Fixing fields (E17)

The first structure an assistant builds will be wrong somewhere. Fixing it must be easy and direct, without asking an assistant.

Every field has the same menu wherever it appears: on a table column, a card, a record or a form.

| Action | What it does |
|---|---|
| Rename | Changes the name. No data is touched |
| Change type | Text to number, date, options and so on. Values convert, and any that cannot are kept and marked |
| Split | One field becomes two or more: a name into first and last, an address into its parts |
| Merge | Two or more fields become one |
| Turn into options | The distinct values of a text field become a fixed list of options |
| Turn into a collection | The options become records of their own, linked back |
| Hide, delete | Hides it from this view, or removes it. Removed values come back if the change is undone |

How each one works:
- **Preview first.** A few real rows are shown before and after. Nothing changes until the user accepts.
- **One undo.** The whole change, definition and data together, is reversed in one step from the timeline.
- **Point and say.** Pointing at a column and saying "split this into first and last name" does the same thing.
- **Simple rules run in code.** Splitting on a separator, joining with a space, converting a type.
- **Fuzzy cases go to an assistant.** Splitting free text that follows no pattern is done record by record by an assistant, and comes back as a preview to accept.

The data side of these changes is in [02-data-model.md](02-data-model.md).

## Kinds of page

All are component lists. The kind changes the frame. No page scrolls: content that does not fit its panel becomes tabs or steps ([04-ui-library.md](04-ui-library.md)).

| Kind | Frame |
|---|---|
| page | A panel that fits without scrolling |
| home | A module's overview: the page the module opens on. One per module. The workspace has none, because its home is the room |
| sheet | A full-width table view with formulas and summary rows |
| deck | Components grouped into slides: a run of pages scrolled one at a time, each fading in as it arrives, with a present mode. For what is read through rather than worked in ([29-delivered-records.md](29-delivered-records.md)) |
| folder | A container that lists other things |
| record | A record opened as a page: its fields, its body (or its design, when an assistant delivered it: [29-delivered-records.md](29-delivered-records.md)), then its linked records, one table per linked collection in either direction, with a line to add one already linked. It opens centred, at the side or full ([27-room-to-work.md](27-room-to-work.md)) |

## Navigation

The personal rail always includes Home, Mission Control, standalone pages and modules. Each module group includes its overview and pages. Calendar, My Tasks, Inbox, Waiting, Passes, Lists and Curios appear individually when they have qualifying items. Folders appears with an owner folder, uploaded file or desktop wallpaper. In Grid, files and folders can be positioned freely and given icons. Each folder can have its own background. Personal destinations use the Mission Control backdrop and centered heading. Their qualifying shortcuts expand alongside Home and Mission Control in a three-column grid, while module navigation keeps its ordinary rows (E3, E16). Shortcut labels take up their final space as the rail opens. Rail text fades in once the rail reaches its full width. When leaving, it fades out immediately in place before the grid folds and the rail narrows (E6). See [personal views and workspace folders](personal-workspace/README.md) and the [sitemap and wireframe](personal-workspace/diagrams.md).

- **Home is the room.** Opening Opal shows the room ([15-spatial-shell.md](15-spatial-shell.md)): the helpers at home and Opal as an orb in front of them while you talk with it ([22-room-life.md](22-room-life.md)), with a greeting above, and below the room one large tile per module (its few figures, up to five rows of what wants the owner, then its quick actions), headed by the module's icon and its name. **The greeting** is one short, simple sentence from Opal, never two thoughts joined (no and, but, so), often a casual question (Happy Friday! How was the workout?), about the owner's day as the workspace knows it: what was planned in the last hours is taken as done and asked about (how was the workout), what is close is nodded to, and otherwise it greets for the time of day and the weather. It reads the records dated within a day and a half of now and those just added or changed, on the agent's small model with no tools, and keeps the line until the part of the day or what it read changes (at most every forty minutes). Until it has one, and when it fails, a plain hello by name stands in. The name comes from this computer's account, never asked for. Under it, one quiet line, all in the same thin, half-transparent ink: the time, the day and date (11:30am, Fri 27 Nov), the weather as a single-colour icon and the degrees (the condition shows on hover). No count of what waits: that is the bell's (the owner removed it on 2026-12-04). Times are twelve-hour and degrees Celsius unless the owner picks otherwise in Settings, under Look; that choice is kept on the computer, not in the workspace. Nothing else (E16). **The tiles are below the room**, under the title Mission Control. Home scrolls between two stops, the room and the tiles, always snaps to one, and always opens on the room. Going down, the greeting lifts away and the room stays where it is but blurs until nothing in it can be made out; once the scroll rests, the title and then the tiles float in one by one over it. Over the room the scroll would go to the room, so one flick there is passed on. The tiles stand in two columns, with a third or more as the window has room (360 px for additional columns), and stack in one on very narrow windows; with fewer tiles than columns they stay together in the middle, none wider than 560 px. A lone tile fits its contents up to 380 px wide. With helpers it shares a centred row with their growth panel, one normal gap between them, and its quick actions sit at the foot. With multiple tiles or an empty state, the right fifth of the available width is for helper growth when present ([10-maturity-and-growth.md](10-maturity-and-growth.md), E13, E16). When helper growth is present and there are no tiles, a panel fills the available tile width and height with “No cards yet” centred inside (E16). On narrow windows helper growth sits below the tiles or their empty state. With no helpers the tiles use the whole width between the rail's side and its mirror. Notifications and tasks overlay the page at the top right at every width. The tiles, helper growth and Published gallery keep their position and size when an overlay appears, expands or closes (E6). A tile carries no stage glyph. **Icons are one kind.** A module's icon and a page's icon come from the same fixed set and are drawn the same way, in the regular form, with no plate behind them; a module's takes the module's colour. Each is the owner's to set: pressing the icon, on the tile or beside the page's title, opens the same grid of icons, with a row of colours above it for a module. The rail shows a page's icon. A module's overview has no icon of its own: it shows the module's, beside its title and in the rail, and pressing it there opens the module's colours and icons. So a module has one icon, set in one place. Modules are not objects in the room: the rail is the way to them. Opal draws this itself. No assistant writes a home page for the workspace.
- **A tile shows what wants the user now, never counts of what is in it.** Up to five rows, in this order: what someone asked of the user (the module's `asks` query, plus waiting proposals from its assistants), things to actually do (`todo`, late first, with a check that marks them done), and things suggested (`ideas`). Below them, up to three quick actions the user takes often, such as logging a meal or saving the place they are at: each adds a record, asks only its `ask` fields inline in the tile, and fills `$today`, `$now` and `$here` itself (E16). **Above the rows, the figures the owner moves**, in a line under the module's name (owner, 2026-12-04): three at the most, each one number with its label, and against its limit or goal as a bar when it has one (0 / 3,000 Monthly budget, 0 / 25 Food today). They are the module's `metrics`: a label, a query that gives one number, a `max`, a format. A module that names none shows the first Meters of its overview, read from the root down, so the tile and the overview agree with nothing written twice; `metrics: []` shows none. A figure opens the overview. All of this lives in the module's `focus` in `egg.json`, written by the assistant that builds the module and checked like any query (a metric's query must give one number). A module with no `focus` gets one inferred: open records of a collection that can be done, due within a week or undated, and adding to its first collection. Proposals from assistants outside any module stay on one Waiting tile.
- **A module opens on its overview.** Picking a module tile shows its overview first: its one page of kind `home`. The page title and its rail label say `[Module] overview`, in the rail opened from icons too, so the icon has a clear name. Folders → By module lists its workflow pages. A home page with no module, from a workspace made before this rule, is the overview of a workspace with one module. With several modules it belongs to none, since it was about everything; it shows in the rail beside Home until an assistant tidies it away. Nothing is rewritten by Opal itself.
- **Many of one thing is a list, then one.** Trips, meals, clients, places: each is a record, never a page. The module lists them on a page, picking one opens its record page, and that page shows what belongs to it (a trip's bookings and places). So a new trip is a row, the rail stays one line per page, and the module still opens on its overview. No page is named after one item, and an overview links to the list, not to one item. The assistant is told this, and the checker enforces it (rule 9 in [04-ui-library.md](04-ui-library.md)). An older workspace that breaks it is tidied by its assistant, not by Opal.
- **The top bar shows only what is live.** At its left end the Opal mark is a button: it goes home, the room, from anywhere (owner, 2026-12-06). At its right end: the bell while anything waits, then the work in flight while there is any (pressing it puts its chips away, [26-several-at-once.md](26-several-at-once.md)), then the canvas while it is open or holds a card, then the hand while the camera is on. Search, timeline, usage, hands and settings (and the canvas, when it is empty and shut) are behind one arrow, which opens when rested on or pressed. The top left carries Opal and a small vector mark based on its colour orb. Growth opens from a helper’s window or a marker.
- **Settings is three pages, one at a time** (owner, 2026-12-07). A side column picks them: General (Voice; then Connections: account, cloud, channels, people, apps, wallet, logins, hands), Helpers (Work: budget, heartbeat, polish; then Connections: the coding agent's row, Claude and ChatGPT subscriptions, world builder; then Models: coding agent, Opal, helpers, on a limit; then Model keys: OpenAI, Anthropic, Decision API) and Look (no heading of its own). A hairline parts the sections of a page. The sheet keeps one size; only the page scrolls, and the page last open opens again. Helpers is the busiest: check it whenever Settings changes (E16).
- **The way around sits beside the page.** An open or keyboard-focused destination stays reachable while its last item disappears. Pinning keeps it across sessions. Unfiled holds items with no placement, and By module leads back to existing workflows. A source opened from a personal destination returns to the same place on Back. World keeps its existing rail (E3, E6, E16).
- **Pins.** Any page can be pinned: it then also sits with the other pins in the rail, and keeps its place in its module. Resting on a page in the rail shows a pin; pressing it pins or unpins. One record can be pinned too, since it opens as a page: the pin is at the top of its page, beside the bin. In the rail it goes by its title under its collection's icon, opens over wherever you are, and is gone when the record is. The owner pins as many as they like (decided by the owner on 2026-11-25). Assistants share three places between them, never more: a page earns one when something on it is due in the next few days, with a last day after which the pin goes by itself, or when the owner opens it far more often than the rest. An assistant's pin shows a spark in place of the pin, and its reason, a few words, when pointed at (E16). Pressing it takes it off, and no assistant pins that page again for 30 days. Pinning it from its place in the module makes it the owner's, which frees the assistant's place. No assistant removes or replaces a pin of the owner's. A keeper pins only its module's pages. Pins are how the app is used, not what it is: they live beside the data (`pins`, and `visits`, a count of each page opened per day), not in the definition. The daily look is in [06-hatchlings-and-bus.md](06-hatchlings-and-bus.md).
- **Picking an assistant talks to it.** In the room, from search, and from the blob resting by the line you talk into, an assistant's name opens its conversation with the line ready ([17-conversation.md](17-conversation.md)). Resting the pointer on the blob, or pressing it, lists every assistant above it, to the right, the one you are talking to marked; its stage glyph, beside the name, opens its growth view. The cursors of other assistants at work rest in that same place, small ([17-conversation.md](17-conversation.md)), so the list is how you turn to one.
- **The tree.** Each page names its `parent` and has an `order` key. The sidebar and the sitemap are derived from that. There is no navigation file for everyone to edit.
- **Sitemap.** The rail is the sitemap: every module and page, always beside the page.
- **Breadcrumbs.** Always present, always the true path.
- **Search palette.** One shortcut opens it, ⌘K, from anywhere: inside a website or an embed too, since the bridge passes the key on. The key is shown at the end of the line until something is typed. It searches pages and every place on them, records and their designs, websites, kept files, assistants and actions ([02-data-model.md](02-data-model.md)), and it is the fastest way to move. It matches from the start of a word first, then letters anywhere in one. A hit shows its name, a few words around the match, and at the end the way to it (Guide › Training). Picking a hit closes the palette and then opens the hit, so a hit that is itself a sheet stays open. **A hit opens at its place**: the tab, the fold of the page, the accordion, the toggle or the drawer that hides it opens, the block is brought into view and lit for a moment, and the words looked for are marked; a website goes to the right page of itself and marks them there; a file no page or record shows opens in a sheet. Nothing of this is kept: the place is forgotten a few seconds later (`core/reveal.ts`). **Look deeper** is the last row once three letters are typed, and the row Enter takes when nothing matched: a small model that is neither Opal nor a helper says which places most likely hold what was meant ([02-data-model.md](02-data-model.md)). The row reads Looking while it works; its places come first in the list, and the words it suggested are marked when one opens. With nothing to add it says so in two words. Typing again starts over.
- **Explorer.** A folder page is a file browser: the folder tree beside what the open folder holds, as a list or a grid, with the path above. Folders sit inside folders as deep as the owner likes, and hold references to anything: pages, views, records of any collection, files. The same item can sit in several folders, because a folder holds references, not the items. Dragging an item onto a folder moves it; dropping files from the computer adds them; removing a folder moves what it held up one level. The items are one flat list in `FolderView`, each naming the folder it is `in`, the way pages name their parent.

## What an assistant may do here

- Create and change pages and views by writing these files in its worktree. Before choosing blocks, sketch the page as an ASCII wireframe and decide the visual hierarchy from the user's task. Do not start from a dashboard recipe or make a table the default when another presentation better fits the work.
- Only with components from Opal's catalogue, bound to fields that exist.
- It must pass the checker loop in [04-ui-library.md](04-ui-library.md) and the gate.
- It should build the smallest page that serves the ask, and record what it left out ([05-agent-runtime.md](05-agent-runtime.md)).
