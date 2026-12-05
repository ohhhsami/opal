# 04 UI library

What this file decides: the block vocabulary all generated UI is made from, how it looks, and how it is governed. Serves E5 and E6 in [00-brief.md](00-brief.md). The spec format that places blocks is in [03-pages-and-views.md](03-pages-and-views.md).

## Three properties

1. **Quiet.** Content looks like content. Controls appear when you reach for them.
2. **Wide.** 87 blocks as built, so an assistant can always name the right thing and never has to improvise.
3. **Governed.** An assistant can only place blocks and fill typed props. It never writes CSS, classes, colours, HTML or JavaScript. A checker rejects anything else in the same turn.

Wide and quiet work together: the breadth is what makes governing possible, and the quiet rendering is what keeps a wide vocabulary from looking busy.

## Quiet rules (how blocks render)

- A field at rest is plain text. Its edit affordance appears on hover and focus. No box around inputs at rest.
- Click to edit in place. No separate "edit mode" and no save button for single values.
- One accent colour for controls. Charts take their colours from the workspace accent and its studio light. Other colour carries data meaning (a select option, a status). There is no grey: surfaces are white, soft surfaces and hover states are a tint of the accent, and shadows are the accent colour.
- Lines separate data (table rows). They do not frame decoration. No card inside a card.
- No decorative icons inside content. An icon appears only where a block declares an icon prop, and is chosen by name from a fixed set. The drawings are Fluent UI System Icons ([16-technology-choices.md](16-technology-choices.md)).
- Depth belongs to the room, not to the content. Panels float, cast shadows and move in 3D ([15-spatial-shell.md](15-spatial-shell.md)). What is inside a panel stays flat and quiet.
- Empty space is the default separator. Density is set by one page-level setting, never per block.
- **Every view is a place to add to** (owner, 2026-11-30). A collection is there to be filled, so the way in is always in sight, the one control shown at rest: New in the view's bar, which opens into one line (quick-add parsing, below); a New under each board column that sets that column's value, and an empty column drawn as a soft dashed place the size of a card; on a calendar or timeline, today unless the line names a day. A view with nothing in it never shows a blank box: it shows the collection's icon, "No tasks yet" and the line, open. A search or filter that finds nothing shows No matches and Clear. A board's column for records with no value appears only while there are some. Code: `packages/blocks/src/render/layouts/add.tsx`.
- **What appears on hover has its own place, never on top of content** (owner, 2026-11-30). A view's bar is always there: search and Full screen fade in at its right end, beside New, so they cannot cover a record or a column. Any other big block keeps Full screen in the gutter, under the block's handle; in a row, above the block beside its handle.

## Least input (E16)

The app asks for as little as it can.

- **Ask only what cannot be worked out.** A form shows the fields that need a human. Everything with a default, or that an assistant can derive, is filled in and tucked behind "more".
- **One line is enough.** Quick-add takes a single line, typed or spoken, and the assistant sorts it into fields: "lunch with Dana Friday, 40 dollars" becomes a name, a date and an amount. When the collection has an image field, the bar also takes a picture (picked, pasted or dropped), shows it as a thumbnail and saves it with the line.
- **Pick, do not type.** Options, dates, people and relations are chosen, never typed out.
- **Take anything.** Pasting or dropping text, a file or a link onto a collection creates records from it.
- **Never ask twice.** A value the workspace already holds is reused.
- **A form step shows at most five fields.** More than that becomes steps. The checker enforces it.

## Point and ask, in place of explaining (E16)

The interface does not explain itself. There is no helper text, no intro text and no tooltip prose.

No emoji, anywhere, ever. Meaning is shown with an icon from the set and with colour. The checker refuses emoji in any name an assistant gives (a module, collection, field, option, view, page or assistant), the data tool refuses it in what an assistant writes, the card tools refuse it on cards, and it is stripped from what an assistant says. What the user types is theirs.

Nothing an assistant shows is a wall of text. A card is read at a glance: a title, at most one or two short sentences, then points. A point is a label of a few words with an icon and a tone that say what it means before it is read: green good or done, amber needs attention, red a problem, blue information, violet an idea. A note over 220 characters or three lines is sent back by the card tools to be broken into points, or into a table, chart or view. Every select option an assistant makes gets a colour, and every page and module an icon.

An icon with no words still has a name. Rest the pointer on it, or reach it with the keyboard, and its name appears beside it with its shortcut: one or two words, never a sentence. One layer does this for every button, reading the button's own label, so no icon ships without one (`apps/web/src/views/Tips.tsx`).

When something is unclear, the user points at it (mouse, keyboard focus or hand) and asks. The assistant answers in one spoken bubble: what it is, where its data comes from, why it is there.

To make that answer good, an assistant records a one-line reason for each block and field it creates. The reason is stored as metadata on the component. It is never drawn on screen.

## No scrolling (E18)

A page is a panel in the room, not an endless document. It fits its panel.

- Every block declares its height in rows. A page has a row budget. The checker adds them up and rejects a page that goes over, with the instruction to split it.
- Too much content becomes **tabs** (parallel things) or **steps** (things done in order). Both are blocks in the library.
- A collection view has a fixed height. A long list is handled inside the view, first by filtering, search and paging, and only then by scrolling within the view itself. The page around it never scrolls.
- A record with many fields groups them into tabs.
- Secondary content opens over the page instead of lengthening it: a drawer, a dialog, a popover, a fold. Panel sizes, nesting and those blocks are in [27-room-to-work.md](27-room-to-work.md).
- At runtime the renderer measures real height. On a small window a view first gives up height, down to five rows, and scrolls inside itself. If the panel would still overflow, its lower sections fold into tabs automatically, marked by dots. A wheel or trackpad swipe over a folded page turns one fold, as on a deck; something inside that still scrolls that way takes the wheel first. Nothing is ever cut off with no way to reach it.
- A long read can scroll inside a reading block. A record write-up uses Back and Next when it fills its panel, including a document a helper brought back ([29-delivered-records.md](29-delivered-records.md)). A deck moves page by page, snapping, and each page fits. A page is never allowed to scroll just because a helper put too much on it.
- What scrolls takes the wheel from anywhere over its panel, its head and margins included, unless something under the pointer still scrolls that way. A deck turns only by its own wheel (`packages/shell/src/panelWheel.ts`).

## Vocabulary

Families and their blocks. Names are final enough to build against; props are defined per block in code.

| Family | Blocks |
|---|---|
| Text | heading, text, bullet-list, todo, quote, callout, toggle, code, divider, lead, points, facts (the last three for delivered content: [29-delivered-records.md](29-delivered-records.md)) |
| Field (an editable value) | text, number, money, date, date-range, select, multi-select, checkbox, rating, progress, person, url, email, phone, file, image, relation, formula |
| Collection view | table, cards, board, calendar, timeline, list, gallery, chart, CompareChart |
| Summary | stat, stat-row, sparkline, meter, trend, leaderboard |
| Record | record-page, record-peek, property-list, linked-table, status-path |
| Input flow | form, step-flow, quick-add, filter-bar, bulk-edit, button |
| Layout | page, section, columns, stack, grid, tabs, split, accordion, drawer, dialog, popover |
| Navigation | sidebar-tree, breadcrumbs, search-palette, folder-view, link-card |
| Sheet | sheet (a grid with formulas) |
| Presentation | deck, slide (with a tone, a visual or a picture, and an icon), speaker-notes |
| Media | image, file (with a size, a live preview of the file; alone on a page, the whole page: [33-files.md](33-files.md)), bookmark, diagram, embed, reading (the one block that may scroll) |
| Assistant | assistant-chip, activity-line, proposal-card, growth-marker, ask |
| Feedback | empty-state, toast, confirm |

### Charts (E5, E11, E16)

Pages, saved views and stage cards draw the same grouped values. Use columns, horizontal bars, dots or lollipops for comparisons. Use line, step or area for ordered values, and waterfall for successive changes. Pie, donut and treemap show shares. Funnel keeps stage order. Radar compares at least three measured groups on one scale.

Pareto ranks groups and overlays their cumulative percentage. Scatter plots a numeric group key against its measure. Histogram counts measured groups in equal-width intervals. A category flow draws ribbons in proportion to each group's contribution. Calendar heatmaps place ISO dates on a month grid. Running totals add the signed amounts in order and can show a known budget. CompareChart binds two grouped queries, joins by stable group key and shows both amounts and the change. Money takes the measured field's currency. Chart ideas on a money view opens spending questions that the owner can send to Opal. See [Tracking spending with Opal](spending-charts.md).

Squircle chart surfaces carry the studio backdrop’s soft pools of light. Only the light drifts. Chart points, comparison markers and calendar dates are circles. The running total draws a monotone curve through recorded totals, including refunds, and Step line retains its discrete steps. Category marks and legend keys share a hue across charts and periods. Saved option tones take precedence, and groups without a tone get a colour from their stable key. A green ring marks refunds. Reduced motion holds the light still and shows the chart immediately (E14). Figures use the same type as Stats, bars have rounded ends, and period comparisons show the two amounts when a row is inspected. Chart controls use the view toolbar (E6, E16).

Glass beads show category totals as round iridescent glass. Projected area measures the amount. Each legend bead repeats the colour and reflection of its plotted bead. Selecting a bead or its label shows the category total and share, and the system motion preference governs the reflection (E5, E14).

The line and calendar sample the original bead artwork. One WebGL2 canvas renders a sphere map and a shallow pane from that artwork. Light and dark appearances control the ground, exposure and text separately. Line, area, running total and step share an opalescent stroke. Their beads sit on the trace and have a one-pixel rim in the chart panel colour in either appearance. The treemap divides a single pane into angled cells in proportion to spending. Larger cells show the category share. Selecting a tile gives its amount and share (E5, E14, E16).

Missing measures remain gaps. A saved chart view lets the owner change its style, grouping field, measure and running-total budget.

## Block definition

The library is an A2UI catalogue ([03-pages-and-views.md](03-pages-and-views.md)). Each block is one catalogue component, named in PascalCase: `stat-row` in the table above is the component `StatRow`.

A block is two things in Opal's code: a React component that renders it, and a zod schema that describes it. The schema is the single source. From it the build generates:
- the A2UI catalogue file (JSON Schema), with Opal's catalogue id
- the short catalogue an assistant reads
- the checker's rules

```ts
defineBlock({
  name: "Stat",
  family: "summary",
  oneLine: "One number with a label",
  useWhen: "A single figure the user checks often",
  notFor: "Several figures side by side (use StatRow)",
  allowedParents: ["StatRow", "Section", "Columns"],
  props: {
    label:  text({ maxWords: 3 }),
    value:  bound("number"),
    format: oneOf(["number", "money", "percent", "duration"]).optional(),
    trend:  bound("number").optional()
  },
  editable: ["label"]
})
```

Rules for every schema:
- Every visual choice is a fixed list of options. There is no free-form style property.
- Every text property has a word budget.
- Data arrives by binding to a path, never inlined.
- Behaviour is a function from the catalogue (open, create a record, set a field, run an assistant), never code.
- `allowedParents` says where a block may sit. A2UI enforces it.
- `editable` lists the properties a user can change in place.
- Unknown properties are errors.

The catalogue the assistant reads is one line per block: signature, one-liner, use when, not for. It must stay under about 8k tokens. Item shapes for list properties are included, because a shape the assistant cannot see is a shape it will guess.

## Anti-slop rules

These are checked deterministically and they block. They exist because generated UI over-explains by default.

1. **Word budgets.** Label 3 words, heading 6, button 2, empty state 8, callout 20. Each block's schema sets its own.
2. **No helper text.** Field blocks have no description, hint or subtitle prop. A field has one label. A placeholder may not repeat the label.
3. **No explaining.** A page built by an assistant carries labels and data only: no introduction, no instructions, no description of what the page does. Text blocks are for the user's own writing.
4. **No repeats.** The same field or aggregate may not appear twice in one view.
5. **Summary budget.** At most one stat-row per page, at most four stats in it.
6. **No filler phrases.** A banned list is matched: "Welcome to", "Here you can", "Easily manage", "Get started by", "This page shows", and similar.
7. **Nothing outside the vocabulary.** No raw HTML, CSS, class names, colours or emoji in any prop. The only free-form surface is the `embed` block, and inside it none of these rules apply.
8. **Fits the panel.** The page's row budget is not exceeded, and no form step has more than five fields.
9. **Items are records, not pages.** A new page is an item made into a page, and is rejected with the instruction to make records, when: it has the same blocks as another page of its module (four or more blocks, 80 percent the same, counting which collection a list shows); or its title names a record of its module's collections ("Australia trip" beside the record "Sydney, Australia"; the daemon passes up to 300 record titles per collection); or its title is the collection's item noun plus a name, beside another page built the same way ("Rome trip" beside "Lisbon trip"). A module whose pages change keeps one overview. Pages that were already there are not judged: they go to the assistant as "to tidy" lines with the map ([05](05-agent-runtime.md)), and it fixes them, a card first, when the user's ask touches that module.
10. **A website's data has an Opal page.** A page that is a website (one Embed with a `site`) and reads a collection is rejected (`site-data-page`) unless a page of blocks shows that collection, by a view of it or a block that names it. Removing that page is rejected too. What was already so in an older workspace is on the assistant's tidy list instead.

The assistant designs before it selects blocks. It first sketches a small ASCII wireframe for the page, including the rail destinations when planning a module, and checks that the most important summary and action are visible without opening a tab. Then it maps the sketch to the catalogue. This is not a new fixed template: choose the visual form from the user's task and data. A table is one option among table, list, board, calendar, timeline, cards, gallery, chart and composed blocks. Use a real checkbox or a clearly tappable done control for binary tasks; do not make completion depend on opening a record or changing an inconspicuous status field. Keep distinct features as named pages in the rail; tabs are for related alternatives or compact parallel slices.

One flag-only check on top: a small typed-judgment model answers "does this text explain the interface, or name the thing?" for each text prop. A flag is shown in the growth review. It never blocks. See [05-agent-runtime.md](05-agent-runtime.md).

## The checker loop

1. An assistant proposes a page or view spec.
2. The checker validates in two passes. First against the A2UI catalogue: components, properties, options, allowed parents, required fields. Then Opal's own rules: every binding and query resolves against the data definition, and the anti-slop rules hold.
3. Errors go back to the assistant in the same turn, with the exact path and rule. At most three retries.
4. If it still fails, Opal renders a safe default view of the collection (a table) and logs the failure.

The checker must fail closed. If it crashes, the spec is rejected.

## Tokens and themes

- One token file: colour roles, type scale, space scale, radius. Block styles read tokens only. A build check rejects colour literals in block styles.
- Type: Geist for the interface and figures, Instrument Serif for titles, Geist Mono for code. Titles are large and serif, labels are small and quiet, and a figure is the biggest thing in its block.
- Sheets (settings, hands, timeline) are built from the same few parts: a serif title with a close button, named groups, a segmented control for one choice out of a few, a typeface chosen by looking at it, and a row for each thing Opal is connected to, with its state and the one thing you can do about it. A form opens in place, only when asked for.
- A chip that can be pressed fills with the accent when it is on. No control is grey, and none is outlined in ink.
- An answer never looks frozen (owner, 2026-11-30). Accept, Decline, Always, Once, Deny and Send on anything waiting: the pressed button turns while Opal carries it out and the others wait; after 6 seconds a line says "Still working"; a refusal says why in a few words where it was pressed ("Already accepted", "It ran out of time", "Opal is not answering. Is it still running?"). One that is gone or was answered elsewhere leaves with a toast saying so. A second press while one is carried out joins it, so nothing is done twice (`usePressing` in blocks, `http/answers.ts` in the daemon).
- Shape: soft cards with no outlines, a segmented switcher for the few layouts a view offers, round bars filled with a gradient of the accent. A page with a view fills its panel, also when the view sits in Tabs, a Stack or a Section.
- A theme only remaps tokens. The user can recolour and retype the whole workspace from settings. Assistants cannot.
- Light and dark from the start.

## When no block fits

An assistant that cannot express something logs a "no block fits" entry: what it wanted, why, and what it used instead. The log feeds two things: the growth review in [10-maturity-and-growth.md](10-maturity-and-growth.md), and the backlog of blocks to add to Opal itself.

New blocks are added by changing Opal's code. Assistants do not generate blocks at runtime. They may save a recipe: a named composition of existing blocks with bindings left open.

## The embed block

**HTML is for other people** (owner, 2026-12-03). An assistant makes a website or an HTML page only for something people other than the owner will visit or act on: a public site, a landing page, a booking or sign-up form, a board or a game shared with others. What the owner alone looks at or works in (a tracker, a dashboard, a plan, a report, a tool) is an Opal page of blocks, whatever word they used for it. A visual no block can draw is one small inline embed on that page, after a "no block fits" entry.

**What changes on a website lives in Opal** (owner, 2026-12-03). The key things the owner will want to change without an assistant (prices, hours, dates, what is on offer, a switch that shows or hides a part) are records in a collection, drawn by the site from `window.egg`, never typed into its HTML. Beside the site, in its module, is Opal page where the owner changes them: a CollectionView with a QuickAdd per collection. Key things only: copy that stays put stays in the HTML. When the content itself keeps changing (a menu, a schedule, listings, posts), the content is the records and the site is the frame that draws them. Check 10 above holds Opal page in place. Online, a site shows those records as they were when last published ([34-publishing.md](34-publishing.md)).

Opal's strict format (the catalogue, row budgets, word limits, no scrolling) is for Opal's own pages only, so they are easy to generate and consistent. Anything else an assistant makes, a website, a game or a visual no block can draw, is free (owner, 2026-11-30): no size limit, any HTML, CSS and JavaScript, any library, font, image or call on the web, scrolling and motion. `embed` is how such a thing sits on an Opal page. A website is real files in `sites/<page id>/` (index.html and its own assets, never checked as definition) shown by `{"component":"Embed","site":"<page id>"}`. The daemon serves those files from their own origin on this machine, `http://sites.localhost:<port>/api/site/<page id>/`, and puts the bridge first in each HTML page; that host serves nothing else, and the daemon refuses API calls from it. A browser will not let a frame with no origin load files from this machine, which is why a website gets an origin of its own. A small visual can be inline `html` of any length: it renders in a sandboxed iframe with no origin and receives the tokens as CSS variables. Both have a Full screen control. On a page, the iframe receives only that page's named query results as `window.egg.data` (inline: already filled when its script first runs; a website: through `window.egg.onData` and `window.egg.ready`, as soon as it loads); the current record, when there is one, is `window.egg.data.currentRecord`. `window.egg.ops([...])` can create records in collections named by those queries and update, delete or link only records currently in those results. The bridge checks each operation and writes through the daemon's ops endpoint; the daemon refuses every other call from the frame, so Opal data reaches it only through the bridge. The web is open to it, so what the page's queries show can leave the machine through it. A page whose only block is one embed is a site: it fills the space between the rails with no title, sits flat over the room rather than in the 3D scene (HTML-in-Canvas does not paint a sandboxed frame), and scrolls inside itself like a website. Inside Opal only, the bridge also serves search ([02-data-model.md](02-data-model.md)): it tells the app what is written on the page once it has loaded and when that changes (six times at most), shows and marks words a hit asked for, and passes ⌘K and ⌘J on. A published site gets none of that. The assistant designs it with the `design-a-website` skill. Every embed is counted in the growth review. A page made mostly of embeds is a sign the vocabulary is missing something unless the owner asked for a website or custom experience.
