# 20 The whiteboard

What this file decides: what the owner can draw and put on the canvas by hand, how it is picked, grouped and restyled, and what the voice is told about it. It builds on [07-stage-voice-canvas.md](07-stage-voice-canvas.md) (the canvas and its cards) and [18-canvas-sections.md](18-canvas-sections.md) (where cards go). It serves E10, E11 and E16: the owner thinks on the canvas with their own hand, with labels and data, not prose.

Tools sit in a column at its left edge, each with one letter. To draw: Move (V), Pen (P), Highlighter (H), Arrow (L), Eraser (E). To put things down: Note (N), Text (T), Shape (R: rectangle, ellipse or diamond, with words in it), Section (F), Table (G), numbered Badge (B) and icon Sticker (K, from the icon set, never emoji). Then Undo line. Beside the column, the look of the next thing the tool makes: colour (the ink, or one of the five tones, which also tints a note), and per tool the line width, word size, shape and fill, or icon. That look is remembered on the device.

- Text goes down where clicked and is typed into at once; its height follows its words; left empty, it goes. A shape, section or table is dragged out to its size, or made at a set size by a click. Double-click opens words, a section's title or a table cell again.
- A section is a tinted frame beneath everything, with its title on a tab. The tab takes it; a press inside it picks what is there or draws a box. Moving it carries everything whose centre is inside.
- A table starts 4 by 3, its first row a header. Tab and Enter move between cells. When picked, + and × at its right and foot add or remove the last column or row.
- A badge takes the next number on the canvas. Holding Space, or the middle button, pans with any tool. Escape goes back to Move before it closes anything. Lines are kept per conversation in the canvas's own coordinates, so they stay with the cards when the view moves, and Fit all and Clear include them. A note goes down where you click and is typed into at once; left empty, it goes. A card you drag, by its grip or its head, keeps that place on every device and after a reload. The voice is told what is drawn in a few words with the user's turn ("2 lines and 1 arrow in red; section Kitchen, rect "Sink", 1 table, 2 numbered badges"), and a note the user wrote by its words. The agents are not yet told.

With Move, anything can be picked: a card by its head or grip, a thing anywhere on it, a line by touching it, Shift to add or take away. Dragging over empty canvas draws a box that takes in what it touches, but a section only when the box holds all of it (a finger there pans instead). ⌘A picks everything.

- Nesting: ⌘G makes a group of what is picked, ⇧⌘G takes it apart. A click on any member picks the whole group. A double-click goes one level in and picks that member alone; Escape comes back out to the whole group, and Escape again lets go.
- A bar sits over the picked set, or under it when there is no room. It shows the controls for every kind of thing in the set, each showing how the first such thing looks, and changes all of them at once: colour, line width, word size, bold, alignment, shape and fill, sticker icon. Then group, to front (]) and to back ([), copy (⌘D) and remove (Delete). The bar never changes the look of the next thing, and the column never changes what is picked.
- A corner handle scales the picked lines and things. Cards are never resized: their size comes from their content.

## Colour, never grey

- Black is for words and lines only. Every fill, frame, header, disc and shadow is made from a colour: the chosen tone, or the egg's accent when black is chosen. Mixing black into a fill makes grey, which Egg never shows.
- With black chosen, each new section takes the next tone in turn, so neighbouring sections never look alike.
- Fills are lit, not flat: a shape's wash brightens toward its top left, a badge and a sticker are lit discs, and each casts a glow of its own colour.

## As built

- Tools and the look of the next thing: `apps/web/src/stage/whiteboard.ts`, `Toolbar.tsx`, `BoardControls.tsx`. Things: `items.ts`, `ItemView.tsx`, `items.css`. Picking, groups and the bar: `selection.ts`, `SelectionBar.tsx`.
- Lines are `ink` rows and things are `item` rows in the stage table, per conversation, beside the cards. A card the owner placed keeps `at` and `group` on the card.
- Verified and not verified: the whiteboard rows of [12-build-phases.md](12-build-phases.md).
