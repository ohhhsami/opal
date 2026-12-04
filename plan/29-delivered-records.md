# 29 Delivered records

What this file decides: how something an assistant brings back (a reading, research, a brief, a plan) is shown. It is designed with Opal's blocks in a format chosen for it, never left as a wall of text in a field. Serves E3, E5, E11, E16 and E18 in [00-brief.md](00-brief.md). The blocks are in [04-ui-library.md](04-ui-library.md); the inbox is in [09-cloud-halves.md](09-cloud-halves.md).

## The format is chosen when the collection is made

A collection whose records an assistant delivers carries `present`, the format each of its records is designed in. The assistant that makes the collection chooses it from what the owner does with a record:

| `present` | Use when | How it shows |
|---|---|---|
| `presentation` | Read through once, in order: a daily reading, a briefing, findings | A run of pages. The cover is the record's title and short fields; then one idea per page. Scrolling moves one page at a time, snapping, and each page's parts fade up as it arrives. Present fills the screen, with Next to press through it |
| `document` | Kept and looked up: research, a guide, a reference | One measured column (760 wide, centred): the title, the short fields, then the design in sections, each part fading up as it comes into view. It is a long read, so it may scroll (E18) |
| `action` | Something to do now: a plan for today, a checklist, a decision | A page that fits its panel: the Todo, Buttons or Form to act, and little else |

A collection without `present` keeps the editable record of [27-room-to-work.md](27-room-to-work.md): short fields as one list, long text as full-width sections, then notes.

Pages choose the same way by kind: a `page` is worked in and fits; a `deck` is read through, and scrolls page by page as above. Every deck does, not only delivered ones.

## Presenting

Every deck has Present, always in sight at the foot of its rail of dots (owner, 2026-12-03: a full screen to click next, next).

- It fills the screen. Where the browser refuses the screen, it fills the window.
- Under the page, in one place so each press lands on the same spot: Back, where you are (3 / 12), Next (the large one), and Exit. The page keeps that room clear (E16: no control on content).
- A press on the page itself is also Next, except on something to use or edit. The arrows, Space, Page Up and Page Down turn pages; presses in a row each turn one. Escape ends presenting and nothing under it.
- Speaker notes and block handles are hidden. Leaving returns to the same page in the panel.
- While presenting, the deck is drawn above the app, outside its panel. On the HTML-in-Canvas path a page's shader art is not painted when an element inside a panel goes full screen (Chrome 158, 2026-12-03).

## The design lives in the record

A record's `body` is either the owner's notes (text) or a design:

```json
{ "format": "presentation",
  "components": [
    { "id": "root", "component": "Page", "children": ["deck"] },
    { "id": "deck", "component": "Deck", "children": ["s1", "s2"] },
    { "id": "s1", "component": "Slide", "title": "The day", "children": ["l1", "f1"] },
    { "id": "l1", "component": "Lead", "text": "Warm and restless: room to aim at something new." },
    { "id": "f1", "component": "Facts", "items": [{ "label": "Sun", "value": "Sagittarius" }, { "label": "Day", "value": "Yi Si, Wood Snake" }] },
    { "id": "s2", "component": "Slide", "title": "What to do", "children": ["p1"] },
    { "id": "p1", "component": "Points", "items": [{ "label": "Set one clear goal", "icon": "target", "tone": "green", "text": "Say it out loud" }, { "label": "Avoid arguing for its own sake", "tone": "amber" }] } ],
  "notes": "" }
```

- It is A2UI from Opal's catalogue, the same as a page, and may bind `/record/<field>`. The owner's notes sit beside it in `notes`.
- The record's own fields keep the short values (a date, a kind, a score). The long source text stays in its field as data; once a design exists the record shows the design in its place.
- A presentation is a Page holding one Deck of Slides, at most four blocks per Slide. A document is a Page of Sections. An action is a Page that fits.
- The owner edits a design in place, like any page. Edits save into the record's body.

## Colour, motion and pictures

A presentation is never grey text on white. Every Slide has:

- **A tone** (green, amber, red, blue, violet): a soft wash of its colour behind the page, its title and points in that colour. A Slide that names none takes the next in turn, so no two pages in a row look alike.
- **Art** beside the words (above them when the panel is narrow): either a living visual or a picture.
  - A **visual** is a shader from a fixed set, in the Slide's tone, moving slowly: `mesh`, `grain`, `orbit`, `metaballs`, `warp`, `swirl`, `smoke`, `rays`, `cells`, `neuro`, `waves`, or `none`. They are Paper Shaders components ([16-technology-choices.md](16-technology-choices.md)); an assistant names one and never writes a shader. Only the visuals on or beside the screen hold a WebGL context, and each starts mid-flow so it never arrives blank.
  - An **icon** from the set floats over the visual in glass and names the page's idea.
  - An **image** replaces the visual where a picture helps: a place, a thing, the sky that day, a logo, a scene of a story.
- **Motion**: pages snap one per flick; the words rise and unblur in turn as a page arrives, the art scales in, the icon drifts. Reduced motion turns all of it off.

The cover uses the same art: a mesh in the first tone, with the collection's icon.

**Pictures.** The `picture` tool finds or makes a picture, keeps it in the workspace's files and returns its id for a Slide's `image` or an `Image` block, so a design never reaches out to another site when shown. How it searches, takes a page's picture or logo, and makes one: [31-pictures.md](31-pictures.md).

## Blocks for delivered content

Three blocks carry content as typed props, so a finding is never a paragraph:

| Block | Holds |
|---|---|
| `Lead` | The gist in one or two sentences (40 words), set large |
| `Points` | Up to 8 findings or suggestions: a few words, an icon, a tone (green good, amber attention, red problem, blue information, violet idea) and one short line |
| `Facts` | Up to 6 named values set large: a sign, a score, a date, a place |

With them: `Callout` for the one thing to act on, `Todo` for steps, `Chart` or a table for comparisons, `Quote`, `Text` for what must stay prose.

## Who designs it

- **A local assistant** writing a delivered record puts the design in `body` in the same ops batch. The ops tool runs the checker on every design (blocks, props, word budgets, filler) and rejects a record of a `present` collection that arrives as a wall of text (over 220 characters in one value) with no design, with the instructions to make one.
- **The cloud half** only brings the content back. When the local half applies a `data-ops` item from the inbox, each record it creates or changes in a `present` collection that has no design yet gets one short, silent turn of the local assistant: it reads the record and writes the design with `record.update` setting only `body`. The turn waits up to ten minutes for the assistant to be free; until then the record shows as plain text.
- Designing is choosing the best way to present the content, or the action it asks for: every finding stands on its own, every fact of the source is kept, filler is dropped.
- **Links are a choice, not the content.** Inspect a source when the task and access allow. Use a bare link when the user only needs to open or save the destination; a title and link alone are right for an explicit bookmark request. When the user would benefit from understanding, comparing or acting on it here, present the useful substance as a preview and keep the URL as its source. Otherwise, do not reduce a delivered record to a title and link. If the source cannot be opened, say so; do not invent a preview.
- **Stay one useful step ahead.** Anticipate the next context or action the user is likely to need and include it when the source supports it. Choose a format that makes the information clear and engaging; use visuals and pictures when they add meaning, not as decoration. Do not add speculative recommendations or filler. Serves E1, E11 and E16.
- A design's text is content, so text blocks may hold it. Word budgets and the filler list still apply. A document and a presentation are exempt from the row budget; an action is not.

## Not yet

- The cloud half cannot call `picture`; the local half's design turn finds and makes pictures.
- A 3D scene (three.js) as a Slide's art. The shader visuals stand in for it.
- The cloud half is not told to design. It could send a design itself and save the local turn.
- A held `data-ops` item (waiting for the owner) is designed only if it is applied by a later pull; accepting it from the bell does not yet start the design turn.
