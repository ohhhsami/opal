# 27 Room to work

What this file decides: how big a panel can get, how content nests inside content, the blocks that open over a page (drawer, dialog, popover), the ways one field can be entered, and how a view is narrowed. Serves E3, E5, E6, E16, E17 and E18 in [00-brief.md](00-brief.md). The block list is in [04-ui-library.md](04-ui-library.md); pages and records are in [03-pages-and-views.md](03-pages-and-views.md).

## Panel sizes

A panel is never stuck at one size.

| Size | Where | What stays live |
|---|---|---|
| Centre | A record over the page, 640 wide. The default | The record only. The page waits behind it, softened |
| Side | A record docked at the right, full height. Its left edge drags from 380 to 760 | The page beside it, moved over, still usable |
| Full | Any panel, page or record, fills the screen inside the rail and the top bar | That panel |

- Only a structured Opal page offers Side. Entering the canvas drops the previous page’s record. Opening a record from the canvas, Home, a standalone website or a file preview uses Centre when Side is remembered (E3, E11).
- A record's head carries Full and, on a structured page, Side beside pin, bin and close. A page's head carries Full and Close; Close goes Home (owner, 2026-12-03).
- Escape leaves Full first, then closes the record.
- The size chosen for records is remembered on this computer, and so is the side width. Neither is in the definition: it is how the owner works, not what the app is.
- Each record opens as an editable page (E5) with the title, then its short fields as one list of name and value, then each long text field as a section of its own, the full width, then the notes. A text field is long when set to long, or when its value passes 80 characters or a line. In a wide panel the record keeps a 760 measure, centred. Fields never sit in side-by-side columns. A record an assistant delivered shows its design instead of its long text ([29-delivered-records.md](29-delivered-records.md)).
- A long record write-up turns pages in both the standard reader and a `RecordPage` in a custom layout, including one in a drawer. It opens at the first page and shows Back, the page number and Next when needed. Breaks follow the room left in the panel and change when it resizes. Text and lists continue in order, and fields and links still work in place (E5, E16, E18). Side tabs stay beside a long tab on each of its pages, and another tab opens at its own first page (owner, 2026-12-07). A presentation keeps its own deck controls.

## Nesting

Content sits inside content as deep as the data goes. What a page cannot hold at once becomes something you open, never a scroll (E18).

- **Linked records are tables.** Under a record, every collection linked to it, either way, is a tab: records that point at it, and records its own relation fields point to. Each tab is a small table with the title and up to four fields, edited in place, with a line that adds one already linked. Open a row and it is a record of its own, with its own tables.
- **A row opens in place.** In a table whose collection has links, the first cell of a row has a chevron. It unfolds the row's linked records as a table under it, the same tabs, without leaving the page. One row open at a time.
- **`LinkedTable`** places one of those tables on a record page an assistant builds: the collection and the relation field that joins them, and the fields to show.
- **Any big block goes full.** A view, chart, sheet, diagram, embed or long read has Full screen on hover: a view in its bar, any other block in the gutter beside it, never over its content ([04](04-ui-library.md)). It fills the screen with a small header and an exit control, like the virtual computer view. Escape comes back. Embed uses the browser Fullscreen API so its content gets the full viewport.
- Layout blocks nest: tabs inside a drawer, a split inside a tab, a table inside an accordion. The checker counts a page's rows; what sits in a drawer, dialog or popover is counted against that overlay, not the page.

## Opening over a page

Three blocks keep secondary content one press away. Each is a button at rest: an icon, a label of two words at most.

| Block | Opens | Use when |
|---|---|---|
| `Drawer` | A sheet that slides in from the panel's right edge, with Full | Details, a long form or a second view beside the page |
| `Dialog` | A card in the middle of the panel, the page softened | A short task done on purpose |
| `Popover` | A small panel under its button | A few settings, a filter, a small chart |

They render inside the panel, never in a separate layer, so they move with it in the room. Escape and a press outside close them.
When a record panel resizes with a drawer open, the drawer refits in place. The page behind it updates its folds after the drawer closes.

## Folding and switching

- `Toggle` folds one thing away, and may start open.
- `Accordion` holds two to eight folds, one open at a time.
- `Tabs` has three looks: `line` (the default), `pills`, and `side`, a list down the left for many sections.
- `Split` is two panes with a handle between them. Dragging it resizes; the width is remembered on this computer.

## One field, several ways in

A field's type says what it holds. Its `input` says how it is entered, from a fixed list. Unset, Opal picks.

| Type | `input` | At rest | Picked by itself when |
|---|---|---|---|
| select | `menu`, `segmented`, `radio` | A tinted chip | In a form, four options or fewer: `segmented` |
| multi-select | `menu`, `chips` | Chips | In a form, six options or fewer: `chips` |
| number, money, progress | `stepper`, `slider` | The figure, with its unit | Never |
| checkbox | `switch` | A tick | In a form: `switch` |
| text | `long` | Text, wrapping | Never |
| file, image | | Names or thumbnails | A form shows a drop zone |

- `unit` is a few letters drawn after a number: `110 kg`. The field's name then stays a name ("Weight", not "Weight kg").
- `decimals` (0 to 6) fixes how many places a number shows. A formula that gives a number shows at most two unless told.
- All three are set from the field's menu, under Look, and are ordinary definition changes with one undo.

## Narrowing a view

`FilterBar` is a quiet row over a view.

- A search box, then one chip per field (up to four). A chip at rest shows the field's name; set, it shows the value and fills with the accent. Pressing it opens the field's choices: options, a date window, a range for a number, yes or no, words to match.
- With one select field of five options or fewer it is a segmented scope instead: All, then each option.
- Clear appears only while something is set. Nothing here is saved: the saved view is the definition.

## Folders

A folder page is a file browser: folders inside folders, holding references to anything. How it works is under Explorer in [03-pages-and-views.md](03-pages-and-views.md).

## Status

`StatusPath` draws a record's select field as the line of its options, the current one filled, the earlier ones ticked. Pressing an option moves the record there. Use it at the top of a record that moves through states: an order, an application, a trip being planned.

`PropertyList` takes `columns` of 1 to 3. `Callout` tones are neutral, info, good, warn and bad.
