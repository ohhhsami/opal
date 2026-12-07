# 18 The canvas: sections, placeholders and following

What this file is: how cards are grouped on the canvas, what is shown while a card is still being written, and how the view and the cursor follow the work. It builds on [07-stage-voice-canvas.md](07-stage-voice-canvas.md) (the cards and the tools) and [17-conversation.md](17-conversation.md) (the cursor). It serves E10, E11 and E16: the owner sees what is being drawn, where it belongs and which thing is being talked about, without reading for it.

## Sections by topic

- Every card has a **topic**: the subject it belongs to, in one to three words. The model names it; the page does the rest. A topic is never a position.
- Cards on one topic sit together in a **section**: a tinted frame with the topic as its heading. A new topic starts a new section beneath. Sections take the next colour in turn, so two neighbours never look alike.
- Inside a section cards run left to right and wrap, so a wide canvas fills across before it grows down. Sections stack top to bottom in the order their topics first appeared.
- Two topics are the same when they read the same, whatever the capitals and spaces. After placing a card the tool tells the model which topics are on the canvas, so it reuses the exact words.
- A card that names no topic joins the card it was put `next_to`, or else the card before it. Cards with no topic at all form one section without a heading.
- A section behaves like a frame on a whiteboard. Its heading takes the whole section: every card in it moves together and keeps that place.
- A card the owner drags out of its section stays where it was put, kept on the card (`at`), so it is there after a reload, and keeps its topic's frame and heading around it. Placed cards on one topic near each other share a frame. A note the owner puts down has its place from the start, with no frame.
- One card let go of inside a section goes into it: back into its own, or into another, taking that topic. A whole section or several cards moved over another stay where they are put.
- The cards left behind close up, but never under anything placed: a section that would land on a placed frame moves down past it.
- A press is a drag only once the hand has moved a few pixels, so a click on a card, or into its words, never moves or places it.
- An assistant's card the owner moved has a button that sends it back to its section.
- Changing a card keeps its place in order; only a new card goes last.
- Topics come before templates: an arrangement from [07](07-stage-voice-canvas.md) lays the canvas out only when no card on it has a topic.
- This replaces placing a new card at the pointer. `next_to` now means "same section", and `move_card` still puts one card beside another.

## A card that is still being written

- The agent's driver announces a tool call the moment the model begins to write it (`tool_start`), not when its input is complete. For a card it sends the event again as the kind, the title and the topic are finished, read from the half-written input.
- The page shows a **placeholder** at once: a card in the shape of what is coming (points, bars, rows or a picture) with light passing across it, in the accent's own tint. Its title appears as soon as it is known. It sits in its section, in the place the card will take.
- When the card arrives it takes over the placeholder's place, so nothing jumps. If the call fails, or the run ends, the placeholder goes.
- Only the Claude driver sends `tool_start` today. The ACP driver and the voice drawer do not, so their cards appear without a placeholder.

## The view follows the work

- The view is brought to a card when it is **drawn** (from its placeholder on) and when it is **talked about**: the last card whose title, or whose section's topic, is named in what an assistant is saying. So the model is told to name a card by its title when it speaks about it. Names shorter than five letters (four for a topic) do not count: a word like "Plan" turns up in talk about anything.
- **The canvas never opens by itself** (owner, 2026-12-07: it opened under the pointer and the owner lost their place). A card that is drawn, begun as a placeholder, held for a helper without the floor, or named by title in a reply while the canvas is shut joins a list of what helpers want to show. On the canvas a topic also guides the view. The voice can open a card by id or title (E10, E11, E16).
- The list is one card at the top of the column of what waits, above the toasts and the work in flight: each row is the helper's face and the card's title, breathing while still drawn. Three rows show with a count for the rest; pressing the card shows them all, and a press outside shuts it again (E18). Picking a row opens the canvas, frames the card and clears it at once; its x clears it unseen.
- The canvas button is a plain circle like the others, no count (owner, 2026-12-07); pressed, it opens the newest. It sits in the top bar only while the canvas is open or something waits; otherwise it is behind More.
- Framing leaves the column clear as it leaves the captions clear: a card under the column has not been seen.
- On an open canvas a card is cleared once the view reaches it. When the owner's hand kept the view still, the card stays in the list. A card that is removed leaves it.
- How it frames: the whole canvas while that stays readable; else the card's section; else the card. A move made for the owner glides; the owner's own pan and zoom are instant.
- The card is **lit** for about two seconds, so the eye finds it even when the view did not need to move.
- The owner's hand comes first. While the pointer is down on the canvas, and for 2.5 seconds after a pan, zoom or drag, the view is left alone; the card is still lit. Once the owner has set a zoom, following keeps it and only pans.
- What is being said is shown over the lower edge of the canvas. Framing leaves that part clear, so a card is not hidden by the words about it.

## The cursor on the canvas

- An assistant's cursor goes to the **card's own place** from the moment the card is begun, not to the canvas as a whole, and stays with it when the card arrives.
- It looks that card up every frame, so when the owner moves the canvas the cursor moves with it.
- A card that has been moved out of sight is pointed at from the nearest edge of the canvas. The cursor never wanders over the rest of the app looking for it.

## The small map and the list of sections

- A small map sits at the lower right of the canvas, half see-through until the pointer is on it. It draws every section, card, thing and line, and the part in view as a frame. It is there whenever the canvas holds anything.
- A press on the map puts that place in the middle of the view; dragging carries the view along. The zoom is kept.
- Above it, one button opens the list of sections: each topic's section and each section the owner made, by name, with its colour. Choosing one glides the view to it, sized to fit, and following then leaves the view there as after any move of the owner's. Past eight names the list grows sideways; it never scrolls.
- A pinch on the trackpad zooms the canvas about the pointer, anywhere on it but its tool column; two fingers pan.

## As built

- Layout and the matcher are pure functions in `packages/voice/src/sections.ts`. The canvas state is `apps/web/src/stage/canvas-store.ts`. The owner's tools are `apps/web/src/stage/whiteboard.ts` and `Toolbar.tsx`; lines are `ink` rows in the stage table, beside the cards. The half-written input is read in `apps/daemon/src/runs/tool-hint.ts`. The small map is `Minimap.tsx`, its arithmetic `minimap.ts`. The list of what helpers want to show is `showing.ts`, its card `ShowingCard.tsx`, its button `CanvasButton.tsx`.
- Verified on 2026-11-25 in Chrome 158 with real runs of Opal: a placeholder within about four seconds of asking, its title filling in a second later; four cards in two sections; the cursor on each placeholder in turn; the card named in the closing sentence lit; the cursor staying with a card through two drags of the canvas and waiting at the edge when it was dragged out of sight; framing clear of the captions.
- The small map, the list and the pinch were verified on 2026-11-25 in the preview (Chrome 156, the css3d path) with three sections: a choice from the list framed its section, a drag on the map carried the view, and a pinch sent as wheel events zoomed. Not verified: a real trackpad pinch on drawn panels in Chrome 157; the map in dark mode.
- Not verified: dark mode by eye; many sections at once; a canvas with dragged cards and new arrivals together; the voice drawer's cards, which have no placeholder.
