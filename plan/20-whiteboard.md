# 20 The whiteboard

What this file decides: what the owner can draw and put on the canvas by hand, how it is picked, grouped, resized and restyled, and what the voice is told about it. It builds on [07-stage-voice-canvas.md](07-stage-voice-canvas.md) (the canvas and its cards) and [18-canvas-sections.md](18-canvas-sections.md) (where cards go). It serves E10, E11 and E16: the owner thinks on the canvas with their own hand, with labels and data, not prose.

Tools sit in a column at its left edge, each with one letter. To draw: Move (V), Pen (P), Highlighter (H), Arrow (L), Eraser (E). To put things down: Note (N), Text (T), Shape (R, with words in it), Section (F), Table (G), numbered Badge (B) and icon Sticker (K, from the icon set, never emoji). Then Undo line. Beside the column, the look of the next thing the tool makes: colour (the ink, or one of nine tones), and per tool the line's width, breaks and heads, the words' size, the shape with its fill and outline, or the icon. That look is remembered on the device.

- A note is a sticky note: a square of bright paper in its colour, yellow unless one is chosen, deeper along the top, its lower right corner folded, its shadow below it. Its words are as large as the paper allows, until a size is chosen. It goes down where clicked and is typed into at once; left empty, it goes.

- Text goes down where clicked and is typed into at once; its height follows its words; left empty, it goes. A shape, section or table is dragged out to its size, or made at a set size by a click. Double-click opens words, a section's title or a table cell again.
- A section is a tinted frame beneath everything, with its title on a tab. The tab takes it; a press inside it picks what is there or draws a box. Moving it carries everything whose centre is inside.
- A table starts 4 by 3, its first row a header. Tab and Enter move between cells. When picked, + and × at its right and foot add or remove the last column or row.
- A badge takes the next number on the canvas. Holding Space, or the middle button, pans with any tool. Escape goes back to Move before it closes anything. Lines are kept per conversation in the canvas's own coordinates, so they stay with the cards when the view moves, and Fit all and Clear include them. A badge shows its number, or up to three letters typed over it. A card you drag, by its grip or its head, keeps that place on every device and after a reload. The voice is told what is drawn in a few words with the user's turn ("2 lines and 1 arrow in red; section Kitchen, note "Call Ana", rect "Sink", 1 table, 2 numbered badges"). The agents are not yet told.

With Move, anything can be picked: a card by its head or grip, a thing anywhere on it, a line by touching it, Shift to add or take away. Dragging over empty canvas draws a box that takes in what it touches, but a section only when the box holds all of it (a finger there pans instead). ⌘A picks everything.

- Nesting: ⌘G makes a group of what is picked, ⇧⌘G takes it apart. A click on any member picks the whole group. A double-click goes one level in and picks that member alone; Escape comes back out to the whole group, and Escape again lets go.
- A bar sits over the picked set, or under it when there is no room. It has one control for each part of the look of what is in the set. Each opens its choices, shows how the first such thing looks, and changes every picked thing it applies to. Then group, to front (]) and to back ([), copy (⌘D) and remove (Delete). The bar never changes the look of the next thing, and the column never changes what is picked.

## Resizing

The box around the picked set has eight handles: one on each side, one at each corner. A side changes one measure, a corner both, each on its own; the far side stays where it is. Shift keeps the proportions.

- A badge and a sticker are round: corners only, always in proportion, the number or icon growing with them. Stretched one way among other things, they grow by the lesser measure about their own middle.
- Words alone: a side makes them wrap wider or narrower and their height follows; a corner makes the words themselves larger or smaller.
- A line grows thicker only when proportions are kept. Nothing passes through itself, and each kind has a least size.
- The handles come before the tool in hand, so a badge just put down can be resized at once. Cards are never resized: their size comes from their content.

## The look

| Part | Choices | On |
|---|---|---|
| Colour | Black, red, orange, amber, yellow, green, teal, blue, violet, pink | Everything |
| Words | Size S M L XL (and Fit on a note), face plain, serif or typewriter, bold, italic, underlined, struck through, left, centre or right, top, middle or bottom | Note, text, shape, table, section title |
| Shape | Rectangle, pill, ellipse, diamond, triangle, hexagon, star, speech | Shape |
| Fill | Tint, solid, outline only | Shape, section, badge, sticker |
| Outline | Unbroken, dashed or dotted; 1, 2, 4 or 6 px | Shape, section |
| Line | 2, 3, 5, 8 or 12 px; unbroken, dashed or dotted; one head, two or none on an arrow | Pen, arrow |
| Icon | 44 from the icon set | Sticker |
| Header row | On or off | Table |

Words on a solid colour are white on a deep one and dark on a light one such as yellow.

## Colour, never grey

- Black is for words and lines only. Every fill, frame, header, disc and shadow is made from a colour: the chosen tone, or the workspace's accent when black is chosen. Mixing black into a fill makes grey, which Opal never shows.
- With black chosen, each new section takes the next tone in turn, so neighbouring sections never look alike.
- Fills are lit, not flat: a shape's wash brightens toward its top left, a badge and a sticker are lit discs, and each casts a glow of its own colour.

## As built

- Tools and the look of the next thing: `apps/web/src/stage/whiteboard.ts`, `Toolbar.tsx`, `BoardControls.tsx`. Things: `items.ts`, `ItemView.tsx`, `ItemWords.tsx`, `ItemTable.tsx`, `shapes.ts`, `look.ts`, `items.css`. Picking, groups and the bar: `selection.ts`, `SelectionBar.tsx`. Resizing: `resize.ts`, `Handles.tsx`.
- Notes put down before sticky notes existed are cards, and stay as they were.
- Lines are `ink` rows and things are `item` rows in the stage table, per conversation, beside the cards. A card the owner placed keeps `at` and `group` on the card.
- Verified and not verified: the whiteboard rows of [12-build-phases.md](12-build-phases.md).
