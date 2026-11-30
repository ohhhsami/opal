# 17 Conversation: threads, captions and the cursor

What this file decides: how conversations are kept apart, how you see what the hatchling is doing, and where it was summarised. Serves E10, E11 and E16 in [00-brief.md](00-brief.md). The stage itself is in [07-stage-voice-canvas.md](07-stage-voice-canvas.md).

## Threads

A conversation is a thread. There can be many, and you choose which one you are in.

- **A thread owns three things:** what was said in it, the canvas drawn in it, and the first hatchling's memory of it. Switching threads switches all three. A new thread starts with an empty canvas and a hatchling with a clear head.
- **Managing them.** The thread opened from the talk line shows the current thread's name. Pressing the name lists every thread, newest first, with when it was last used and how many cards are on its canvas. Plus starts a new one. A thread can be deleted from the list. An empty thread is reused, so pressing plus twice does not pile up blanks.
- **Names.** A thread is called by the first thing you said in it.
- **The canvas says whose it is.** The canvas header shows the thread's name beside the title.
- **When it was summarised.** An agent that runs out of room replaces the earlier part of its conversation with a summary. When that happens the thread shows a line across it, "Earlier part summarised", at the place it happened. Nothing is hidden: what you said is still above the line. If that line worries you, start a new thread.
- **Voice.** A live voice session ends when you switch threads, so one thread's talk never leaks into another, and a new one starts in the new thread. What the voice is saying is never cut: the old session stops hearing at once, finishes the words it is on (up to 10 s), then fades out over 0.8 s (the owner, 2026-11-30). Voice is given the last twelve bubbles of the thread when it starts.
- Older eggs had one endless conversation. It becomes their first thread and keeps its memory.
- Other hatchlings (the ones that run on a schedule) keep one memory each, not one per thread.
- **A helper has its own conversation.** Picking a helper (from the blob by the line, its sheet, or a proposal) opens its conversation in place of the thread: its name at the top, everything ever said with it below. It matches its one memory, so there is one per helper. Nothing said with a helper, nor its "Earlier part summarised" line, goes into a thread, and its longer words stay in its conversation rather than on the thread's canvas. Work the first hatchling hands a helper is the exception: its words land in the thread where it was asked, and in the helper's own conversation too, under the work's name, so that conversation holds everything the helper did, is in the list, and is what turning to the helper opens (the owner, 2026-11-30: it was empty and missing from the list). The helper keeps the floor when its conversation is shut: the line still talks to it, and its words show above the line, until you turn to another ([26-several-at-once.md](26-several-at-once.md)).

## Talks

A talk is any conversation that is not a thread: the user with one helper, two hatchlings on their own, or a group.

- **Hatchlings talk to each other.** The `message` tool sends one short message to one hatchling (their pair talk) or several (a group), or into a talk the sender is already in, and waits for the replies. Each one reached takes a turn in that talk and its final words are posted there. A chain ends two messages deep, and a hatchling is never asked by one it is waiting on, so two cannot loop.
- **Groups.** The user starts one by picking two or more hatchlings. What the user says in a group, or in a talk they join, is a turn for every hatchling in it. A talk the user has spoken in shows a small person beside its faces.
- **Memory.** Each turn in a talk is given its last twelve bubbles. The first hatchling has a memory per thread and per talk; every other hatchling keeps its one memory.
- **The list has three tabs** (E18): You (the threads and each helper's conversation), Hatchlings (pairs), Groups. Each row shows whose it is by face; a helper's conversation is tinted so it reads apart from the threads. Faces above the tabs keep only the conversations one hatchling is in. A pair or group can be deleted; a helper's conversation cannot, as its memory stays.
- Stored as bubbles whose `thread` is the talk id (`w.<hatchling>`, `p.<a>.<b>`, `g_…`) in a `talks` table with kind, members and whether the user is in it. `GET/POST /api/talks`, `GET/DELETE /api/talks/:id`, `POST /api/talks/:id/say`. A `talks` event tells pages the list changed.

In the daemon: a `threads` table, a `thread` column on every bubble and card, the current thread in `meta`, and the first hatchling's agent session stored per thread. `GET /api/stage`, `POST /api/threads`, `POST /api/threads/:id/open`, `DELETE /api/threads/:id`. A `thread` event on the stream tells every open page to load the new one.

## What waits for you

Anything that needs your yes or no shows as a toast that stays, under the top bar, wherever you are (`apps/web/src/views/Waiting.tsx`). It never opens the conversation by itself.

- **What gets one.** A proposal waiting to be accepted, an arrival included, a choice card a hatchling asked, and an approval a hatchling's cloud computer is paused on ([09-cloud-halves.md](09-cloud-halves.md)). Not what you can already see: a proposal the open thread lists, or a choice while the canvas is open.
- **What it holds** (E16). Who asks, the proposal's title and facts or the question, and the answers: Accept and Decline, the choice's options, or Deny, Always and Once for a cloud approval. Pressing the name opens where it was raised.
- **It stays** until answered or dismissed. Dismissing puts the toast away, across reloads, and leaves the thing waiting in the conversation or on the canvas; the dot on the conversation button still says so.
- **The bell collects them.** A bell at the right end of the top bar is there, with a dot, while anything waits. Pressing it lists everything that waits in the toasts' place, including what was dismissed or can be seen elsewhere, each with its answers. Pressing elsewhere shuts it. With nothing waiting there is no bell.
- **What the talk leaves behind goes by itself.** Four seconds after an exchange, a small model reads the waiting proposals and offers against what was said since they were raised, and names the ones the talk has left behind: no longer wanted, replaced, or already settled another way. Those are taken back (`apps/daemon/src/hatchlings/withdraw.ts`): the proposal becomes stale, the offer's card goes, and one toast says "Withdrawn" with its title. It is a real model and not a judge, because this is read in context. It is one short turn of the agent the hatchlings already think with, on its small model, with no tools and no key of its own. Nothing is read until the user has spoken since, or twice for the same talk. In doubt, failed or unreadable: everything stays. A question a run is paused on and a cloud approval are left alone: each ends by its own clock. Built work held for the owner (a clash, a change that waits for a yes) is never taken back: on 2026-11-30 a clash taken back this way lost a whole module.
- **No scrolling** (E18). Three toasts show, five in the bell's list, and a count says how many more.

## The hatchling's cursor

A hatchling's presence is a cursor made of glowing liquid (`apps/web/src/wisp/`). You see where it is and what it is doing without reading anything (E16).

- **It goes to the work.** When an action has a place on screen, the cursor flies there and moves around inside it like a pointer: the collection view it reads or fills, the record it changes, the page it edits, the canvas it draws on. The place comes from the run's own events: a file path under `pages/`, `collections/` or `views/`, or the input of an Egg tool.
- **Work on another screen is brought to you.** When the place is not on the screen in front of you, a mini window shows it at the lower left and the cursor works there as a dot ([19-mini-window.md](19-mini-window.md)).
- **Otherwise it stays by the line you talk into.** Thinking, shell commands and anything else with no place of its own happen there. The hatchling with the floor rests there: the first, or a helper you turned to. One that waits for you shows as a face above it. Pressing it lists the hatchlings to switch to ([03-pages-and-views.md](03-pages-and-views.md)). Each keeps its own hue wherever it stands.
- **At rest it is the hatchling itself.** The balls gather into its creature, the same species as in the room ([15-spatial-shell.md](15-spatial-shell.md)): each ball wears the creature's colour, and a face is drawn on the head, with eyes that blink. It breathes, hops and wags. When work begins the balls let go, run back to the glow and pour into the shape of the action; when it ends they gather again. Before the first hatchling has hatched, it rests as a small pool that never quite holds a shape.
- **It is metaballs.** Thirty balls on springs, each a little late, drawn by one fragment shader that merges neighbours into a single body with a faint halo. Each ball's field reaches only a little past it, so shapes keep a crisp outline and join with a tight crease; it is lit as matte felt with a broad, faint highlight, never glossy. As its creature at rest the field is tighter still, so each part keeps its own form. It stretches when it travels and pours from one shape into the next.
- **Its shape is the action, moving.** The balls arrange into the icon of what is happening, and the icon does the thing: a prompt whose caret blinks (shell), a lens that scans (reading), a pencil leaving a line (writing), rows that fill (data), a tick that draws itself (checking), a frame traced by a pen (drawing a card), a question mark (asking you), a signal going out (the web), a drop that splits (a helper sent off), three dots (speaking), an egg (the stork), a tick or a cross at the end.
- **Pointing reads as a cursor.** While it works on something on screen, a small outlined arrow sits at the liquid cursor's upper-left edge. It disappears at rest; on the mini window the cursor stays a dot (E11, E16).
- **Each kind of hatchling has its own look at work.** The first thinks as a core with thoughts circling. An analyst is bars, a reviewer an eye, a tidier a grid snapping into rows, a grounder two links, a researcher the signal. Each also has its own hue, turned from the accent. Up to four cursors show at once.
- **Quick actions are still seen.** Each act is held for at least 0.7 s and the rest wait their turn. A finished mark shows for 1.6 s.
