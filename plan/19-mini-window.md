# 19 The mini window: work on another screen

What this file decides: what you see when an assistant works on something that is not on the screen in front of you. It builds on the cursor in [17-conversation.md](17-conversation.md) and the placeholders in [18-canvas-sections.md](18-canvas-sections.md). It serves E1, E9, E11 and E16: the work is seen as real UI, where it happens, without a word of explanation.

## When it shows

- An assistant's act has a **place**: a page, a collection, a view or a record. When that place is on the screen, the cursor goes to it, as before. When it is not (you are on the canvas, on another page, or at home), a **mini window** opens at the lower left and shows that place.
- It shows one thing: the newest act, of any assistant, whose place is off screen.
- It stays for as long as one write lasts, however long, and while that assistant thinks between acts, so it does not blink. It closes when the run is over (2.5 seconds after), when the assistant moves on to something that is on screen, when you go to the place yourself, or after 15 seconds with nothing new.
- Pressing it takes you there. A screen that is not part of the app yet cannot be pressed.
- It is never shown while the page it would show is the one open, whether or not the very record or collection being worked on is in sight there. Leave that page and it comes back.
- The canvas is never shown in it. A card waits in the canvas button's list, as in the main window.
- **Minimise** sits in its top right corner and draws it in to a line at the lower left with the page's name: pressing the name goes there, the corner opens it again. Over a website or a file that fills the screen, or a published thing being visited, it starts drawn in. The owner's press holds until the window closes (the owner, 2026-12-04).

## What it shows

- It is a **picture of a screen**: the page drawn at the size of a panel, made small. Nothing in it takes input.
- **A page** is itself. **A collection, a view or a record** is shown on the page that holds it best: the page with that view, else a page with any view of the collection, else a page that names the collection. When no page holds it, the collection is shown alone, as a table.
- **Something that exists** is shown as it is, live. Records an assistant adds or changes land in it as they happen, because it reads the same data as every other view.
- **Something that is being made** is shown as far as it has been written:
  - the title, as soon as it is written;
  - each block, the moment its text is whole;
  - a shimmer in the place of every block the page names and has not written yet. The one being written is the brightest;
  - a collection's columns, one field at a time.
  It wears the accent, as a card being written does.
- A thing that exists and is being written again stays as it is until its new text is whole. Half of the new text would be less than what is there.

## The cursor

- While the mini window shows an assistant's work, that assistant's cursor is **a dot on the mini window**: at the block being written, at the record, at the collection, or else anywhere on it.
- When the window closes, the cursor goes home and takes its shape again.

## How it knows

- **Drafts.** A run works in its own folder, and its files reach the definition only when the run ends. The page keeps the text of each page, collection and view file the run writes as a draft, and lays the drafts over the definition for the mini window only. Nothing else in the app reads a draft. An assistant's drafts are dropped three seconds after its run ends.
- **While the file is typed.** The driver sends `tool_start` again as a file write grows, at most four times a second, with the file's place in the definition (`pages/p_sleep.json`, never the working folder's path) and, for a whole-file write, its text so far. Only pages, collections and views are told of.
- **When the write is whole.** `tool_use` carries the finished text. A change to part of a file is made to the draft, or to the file as the app has it.
- **Reading half a file.** `partialJson` in `packages/schema` reads JSON that is not finished. It keeps finished members and leaves out an open string, a number that may still grow, and a half-written item of a list.
- Claude sends a file as it is typed. ACP agents that write through Opal's filesystem bridge appear in the mini window as soon as each file write finishes; ACP does not report those writes a character at a time.

## As built

- `apps/web/src/mini/`: `drafts.ts` (the drafts and the overlay), `view.ts` (which screen to show, and the blocks still to come), `Mini.tsx` (when to show it, and the picture), `mini.css`. The placeholder for a block that is not written is a hook on `Surface` in `packages/blocks`. The hint is read in `apps/daemon/src/runs/tool-hint.ts`.
- Verified on 2026-11-25 in Chrome 158, in a staging copy, with real runs of Opal while the canvas was open: a new collection appeared as a table and gained its columns; a new page gained its title, then its five blocks one by one as three shimmers ran out; an edit to the collection added a column; the cursor was a dot on it throughout. A second run added three records to that page: the mini window showed the real page, could be pressed, and pressing it went there.
- The ACP filesystem bridge now emits the same finished-file draft event as Claude, so a Codex page build should appear whole in the mini window after each write. Not verified: a real authenticated Codex run; several assistants working off screen at once; a record target by eye; dark mode by eye; a page with tabs being written.
