# 26 Several at once: a turn while it works, several things in one turn, the floor, calling by name

What this file decides: what happens when you ask for something while an assistant is working, or ask for several things in one turn, how several assistants share your attention, and how you turn from one to another. Serves E9, E10, E11 and E16 in [00-brief.md](00-brief.md). Runs are in [05-agent-runtime.md](05-agent-runtime.md), conversations in [17-conversation.md](17-conversation.md).

The task and approval queues use one simple English sentence per point. Steps go in numbered lists. Independent facts go in bullet lists. A delegated task carries a short queue description alongside its private instructions. These rules apply to queue copy (E16).

## The human has the floor

Typed and spoken turns carry the chat source. Reviews, routines, approvals, task retries and helper messages carry their own source through the run, its live words and its saved replies. They stay available under **Updates** in conversation history with a short label. They use separate memory and stay out of speech, captions and the context for the next human reply. When the owner asks about waiting work, the assistant can look it up with `other_work` (E9, E10, E16).

## A turn while the assistant works

You never have to wait for an assistant to finish before saying the next thing, and nothing you say is lost. A turn that arrives while its assistant is working is one of four things. Any turn, busy or not, can also go back to a topic finished earlier.

| Outcome | When | What happens |
|---|---|---|
| Back | The words are about a topic finished earlier in this conversation: they answer it, approve it, change it or ask for more | It is picked up again in its own memory, beside whatever is going on (see Runs beside) |
| Steer | The words are more for one piece of work in flight: they add to it, correct it, change it, answer its question, or carry on the thought that asked for it | That work takes them in and goes on: same run, same folder, same memory. Its present stretch ends and the next begins with the words |
| Beside | The words ask for something new, separate from all the work in flight | It starts at once, beside the rest |
| Pause | Something new that has to come first: quick, urgent, or the work depends on it | The assistant's own work is put down where it is. The new turn runs. When it ends, the work is picked up again, told what happened meanwhile |
| Stop | The user cancels the assistant's own work, or plainly wants something else in its place | The work ends. The new turn takes its place, in the same memory, told the work was not finished. Unless the words cancel it, it is still to do, together with the new words |

- **The assistant decides, not you** (E16). Nothing is asked. A judge reads every piece of work in flight, what the assistant last said, and the new words, and picks one, naming which work to steer ([05-agent-runtime.md](05-agent-runtime.md)). It has two seconds and must be at least 0.55 sure. Spoken words arrive in pieces: a piece that carries on a thought steers the work it carries on.
- **Without a judge, the words decide.** One that cancels ("stop", "cancel", "never mind", "forget it") stops. One that asks to go first ("first", "hold on", "quickly", "before you go on") pauses. A correction ("no", "wait", "actually", "instead"), words spoken over a reply, and four words or fewer steer the assistant's own work. Anything else runs beside.
- **Talking over a reply steers.** The reply is cut where it was heard, and the work goes on with the words, told how far the reply got.
- **A run waiting on a question** takes a matching option or words the judge identifies as its answer. An unrelated turn leaves the question open.
- A run landing its work cannot be steered: the words wait for it to end, then are weighed again.
- A turn with files never steers: files reach a run only when it starts.
- The same rule holds for typed turns, spoken turns, and work the voice's drawer hands over with `ask_thinker`.
- **The stop button** ends everything that assistant has in flight.

## Runs beside the assistant's own

- An assistant has one run of its own, and any number beside it, each in a folder of its own. No cap (the owner, 2026-11-30).
- Work beside that the owner asked for is a **topic**: a piece of work with a short name and **a memory of its own that lasts**. Its run has its own folder. It starts with a clear head, so it is given the work in flight and the conversation so far ([17-conversation.md](17-conversation.md)).
- **A helper keeps one memory of the work it is handed in a conversation** (the owner, 2026-12-06: a helper asked about the order it had just placed said there was none). Every piece of work Opal hands it there, and the turn that brings back its computer's answer ([09-cloud-halves.md](09-cloud-halves.md)), go on in that one memory (`work:<thread>`, `workMemory` in `runs/topics.ts`), with what was written in the conversation since. Only a second piece handed while the first still runs starts with a clear head, as a topic: two runs never share a memory.
- **A topic is named** by the assistant when it splits a turn, else by the first section it puts a card in, else by the first few words that asked for it.
- **A topic can be come back to.** When it ends, its memory is kept with the conversation, with what it was asked and what it last said. Later words about it ("build it", "make it three days") are sent back to it by the decision above, and it is picked up again in its own memory, beside whatever else is going on. A conversation keeps its last twelve topics per assistant.
- **What it did comes home.** When it ends, what it was asked and what it said are also given to the assistant's own memory, at its next stretch of work: the next turn, or the next steer.
- Its words land together under the topic’s name. Only work answering the current human turn speaks. When the owner has moved on, an older result is saved as a task update.
- A run put down keeps its folder untouched. The turn that interrupted it runs beside, so nothing of the first is lost.
- **A run stopped keeps what it wrote.** Stopped by words that do not cancel it, an assistant's own run commits its folder to its branch (`runs/kept.ts`). The next run the owner asks of that assistant, or Retry once for that request, begins from that branch with the data it was waiting to land, and is told to build on it, not start again. Only words that cancel, the stop button, or a chip's stop throw it away. On 2026-11-30 a near-finished Recipe book was lost when a follow-up stopped it.
- **Taking an offer is more for the work that made it.** When the run that made it is still in flight, the offer steers that run. Otherwise, and for a taken heartbeat nudge, it runs beside: a click never stops work.
- While work is put down, any further turn runs beside: there is nothing in flight to end.
- Work that nobody asked for in words (routines, reviews, messages between assistants) still waits until the assistant has nothing in flight.
- Each run lands through the gate by itself. Two that each add a module both land: workspace.json is merged by what it holds. Two that changed the same thing meet as a conflict, which the gate holds for the owner ([11-git-and-history.md](11-git-and-history.md)); the run then says its work waits for the owner's choice, never that it is built.
- **Work can look at other work.** A run beside has only its own memory, so every run has `other_work` (`runs/elsewhere.ts`, read only): with no arguments, the work in flight beside it with its current step and its words so far, the work finished in this conversation and how it ended, what is not done yet, and the owner's other conversations; with `run`, one piece of work in full; with `thread`, one conversation’s messages and saved canvas cards. For helpers, the default list covers their own talks, runs, saved files, canvas cards and records they created or worked on across conversations. An `artifact` ID opens the saved file, record body or card. The local half can also list and open its own private cloud Library directly with `library`, even before a local delivery. Transcript attachments retain their IDs, including long replies delivered by the cloud half. The lookup works across agent sessions (E9, E11). Large reads preview the start or the first literal `find` match. The assistant can page, search or read the whole snapshot with `read_result` ([45-agent-context.md](45-agent-context.md)). Its notes and the brief tell it to look before it answers about, builds on, or asks again for anything other work did or another conversation said.
- A run told something separate while it works never drops its own work for it: it hands the new thing to the beside tool, or does it after. Spoken over a reply, only twelve words or fewer steer without a judge; a longer turn is a thought of its own.
- A question belongs to the run that asked it. Another run ending does not take it away.

## Nothing asked is lost

Every turn the owner gives that starts work is a **request**, kept until it is really done (`runs/requests.ts`, table `requests`). A run saying it is done is not enough.

- **Talk is not a request** (the owner, 2026-11-30: small talk became a task). The same judge question that sets a turn's effort ([05-agent-runtime.md](05-agent-runtime.md)) says whether it is talk, a quick job or work. Talk opens no request, no chip, and no look back. The run starts at once; its request is opened when the answer comes, within four seconds. Without a sure judge, only plain small talk (a greeting, thanks, "how are you") with no word asking for something is talk; a question stays a request, closed by its answer. What talk stops without cancelling still goes on in its run.
- **More for earlier work is not a new request.** Words the judge sends back to earlier work go on with the request that work was asked as.

| The run | The request |
|---|---|
| Its work landed, or its answer came back | Done. With a judge sure the reply waits for the owner ("shall I build it?"), it waits; sure that part is left, it stays open |
| Its change is held, or clashed | Waits for the owner's choice |
| Records it kept could not go in | Open |
| Failed or ran out of budget | Open |
| Cut off by a restart | Continues automatically when its helper is free |
| Stopped by new words that do not cancel it | Carried: it rides with the run those words start, and is done when that is |
| Stopped by the owner (the stop button, a chip's stop, "cancel", "never mind") | Dropped |

- **A restart picks up unfinished requests** (E9, E16). When the workspace opens, its scheduler ticks, or a thread opens, Opal checks the open thread and the helpers’ conversations for work a restart interrupted. The same helper continues its assignment with its topic, surviving draft and last confirmed save. Requests carried together stay together. Runs shows the old attempt as Continued when the new one starts. An unanswered question or approval still waits for the owner. After three consecutive interruptions the request waits for a manual retry.
- Only the owner drops one. Nothing closes a request because the talk moved on.
- A finished run saves its completion check with its final status. A restart resumes that check with the recorded reply. An unfinished goal saves the time of its next attempt with its status and resumes in its original conversation. Its chip says “Opal will try again” while that attempt is scheduled (E9, E16).
- Removing, moving or renaming something requires evidence of the change. A promise to act keeps it open. An approved record change and its acceptance commit together. Reopening an accepted card cannot apply its records twice. The task card includes its pending approval. Accepting a held change sends the request back through verification. Declining it keeps the unfinished request open. A delegated step and its parent status also commit together (E9).
- **It stays in view.** Each request not done and not being worked on is a chip in the column, a hollow amber ring with its name and why it is not done; waiting for the owner, amber. The completion check weighs the request, plan, last report and latest save receipt. A caveat in a delivered result keeps work open only when the owner asked to resolve it. The card shows the owner’s original words when recorded, or the public plan for an older handoff. A partial report shows what was saved and any identified gap. When the helper is free, Opal checks the actual result once, including older partial reports and unverified files. File checks can inspect the original bytes saved for the same request by the same helper across attempts. If that check still cannot confirm delivery, the chip says Verification blocked. The card shows what is missing when known and offers Check again. Opening or closing the card keeps the request in the column until verified (E9, E16). Independent owner decisions each have their own stated question and concrete answers. Each answer belongs to that question alone. A completed request with optional follow-ups stays visible with its last update until its final offer is answered or withdrawn. Declining an optional check keeps the saved result. Without a question, the report has no decision buttons. Ending all future work is a separate, explicit choice in Request details (E9, E16).
- **Unfinished requests** stay on their chips. The assistant can look them up when the owner returns to one. The automatic review receives the list.
- **A reply that says it could not** ("I couldn't find…", or something else done in its place) leaves the request open, "Could not find a way", when the judge is sure.

## A goal: keep at it

The owner asked on 2026-11-30 not to have to keep telling an assistant to find a way. A request can be a **goal**: it is tried again and again, each time another way, until it is reached or the owner drops it (`runs/goals.ts`, columns `goal`, `tries`, `options` on `requests`).

- **Setting one.** There is no button (the owner, 2026-12-03). `/goal` at the start of the line makes the turn a goal, a target showing beside it as it is typed (Tab completes it). Said aloud, a goal in so many words is one too: "my goal is", "make it a goal", "keep at it until", "don't stop until" (`goalInWords` in `runs/goals.ts`), and the voice's `ask_thinker` carries `goal` when it hears one. An open request can become a goal through Request details → Set a goal. The owner can revise its instructions before starting it.
- **Each try is told** it is a goal, which try it is, and how every earlier try ended and what it said, so it never repeats a way that failed: another tool, another source, another approach, or build what is missing.
- **When a try ends not done** (failed, part left, could not, data not saved), the next starts by itself, beside whatever else is going on, in the same memory. A try that fails before doing anything waits longer each time, up to a minute. The same ending three tries running is no progress: it stops, "Same result three times", and Retry current goal resumes automatic attempts. Edit goal opens the saved instructions, with Save goal and retry or Cancel.
- **When there is no way**, after several different ways, the assistant calls `alternatives` with at least three that come closest. The request waits at “Pick another way”. The card names the current goal and labels the outcome of its last attempt. Under “Which goal should Opal pursue next?”, keeping the current goal resumes it. Selecting a suggestion or typing a new goal changes the action to Replace goal and retry. Only submitting changes the instructions for future attempts (E9, E16).
- It waits, never retries, while held for the owner, waiting on an answer, or out of budget. Stopped by the owner, it is dropped.
- **The goal is the owner's yes.** A try does not stop to ask for a go-ahead or a choice it can make itself. It asks only for what only the owner can give: money, a sign-in or key, sending to another person, deleting their data.
- **When it does ask, its panel is for the answer** (the owner, 2026-11-30: it kept calling with only Keep at it, which tried again without answering). Every request keeps what its assistant last said (column `said`), shown in full with the request status. The question and its answer controls come before the work brief (E9, E16). Waiting for you, the panel shows the question and takes the answer, which goes into the conversation and starts the next try; a goal tells every try after it what the owner answered (`POST /api/requests/:id/answer`).
- **Delegation keeps the original request.** Each child has its own run, expected result and optional prerequisite. A failed check keeps the parent waiting and its dependent steps queued. The parent card shows the pending step’s status and opens the helper’s work when available. Private handoff instructions stay out of the status (E16). The helper’s answer or cloud failure appears in the original conversation even after another turn. A blocked step shows its last report on the parent card. A status question or a prohibition on edits needs no save receipt (E1, E9, E16).
- A goal's chip and work carry a target mark in place of the dot or ring, coloured as that would be.

## Looking back

The owner asked on 2026-11-30 that an assistant check its own work after it ends, so it knows when it really missed something (`runs/look-back.ts`).

- **A minute after the last of what the owner asked in a conversation has ended**, with nothing else in flight there, the assistant looks back: one run in a separate review memory, origin `review`, told the whole conversation and what is still not done.
- It checks the workspace itself (the map, pages, records, `other_work`), not earlier replies, for every request, detail and promise, and finishes what was missed the way it was asked. It redoes, improves and adds nothing.
- **Nothing missed, nothing said** (E16): it ends with "Nothing missed." and that is not shown. Otherwise its one sentence on what it finished is saved in history as a review. Its chip in the column is "Look back" (E11).
- Once for each time the owner spoke. A look, and what it hands out, never sets off another.
- The owner speaking to that assistant puts it off, and stops a look in flight; it comes again a minute after that work ends. Work the owner stopped is not looked back at.
- A thread with Opal is its to look at, whoever did the work; a helper's own talk is the helper's. Only the conversation in front is looked at.

## Seeing the work

Work beside is never invisible (E11). Once more than one thing is going on, a column at the top right, under what waits for the owner's yes or no ([32-heartbeat.md](32-heartbeat.md)), shows each piece of work in flight: a chip with its name, its state, and what it does now in its own few words ("drawing", "asking you"). Until 2026-12-04 it was a row above the line; the owner moved it.

- Working: a dot in the accent that breathes. Its tooltip is what it is doing now.
- Waiting for you: an amber ring that calls. Put down: a hollow ring. Waiting for a place: a hollow accent ring.
- The amber chips, waiting for you or asked and not done, lead the column, so none is past the edge (the owner, 2026-12-03).
- Done: a green tick, for a moment, then it goes. Stopped or failed: a grey cross, the same.
- Over a website or a file that fills the screen, what was just said fades out; the column stays, as what waits for the owner does. News (something said, a piece of work starting, changing state or ending, something asked, an assistant starting or stopping) brings them back for a few seconds; resting on the line brings them back while it is rested on. What a busy chip is doing now is not news (the owner, 2026-12-04). As built: `apps/web/src/stage/quiet.ts`.
- **The work column can be put away.** While there is work to show, the Work icon in the top bar hides or shows the column. The icon stays unbadged in both states. Helpers ask for decisions through the notification bell (E6, E16). The choice to hide the column is kept on the computer. Opening a piece of work brings the column back. `WorkToggle` in `stage/Work.tsx`, `hideWork` in `state.ts`.
- Another assistant's work carries its face; in the open panel, pressing the face opens that assistant's conversation. The column holds what is not done in the open thread and in every helper's own conversation. Every chip is in it, one under another, and it scrolls when there is more than fits. This trades against E18, no scrolling; the owner asked for it on 2026-11-30.
- **Pressing a chip opens that work to watch** in a card just above it, in the column (the owner, 2026-12-04; it used to take the conversation's place). The chip stays where it was pressed: what is above slides up by the card's height and what slides past the top of the column hides; when there is not that much above, the chip and what is under it move down by the rest. As built: `apps/web/src/stage/work-room.ts`. If the card at column width is taller than the window, it opens directly in a wider dialog with a blurred backdrop and scrolls inside. A growing card can move into the dialog with its draft intact (E9, E18). Saying something on the line closes it. The panel shows its last steps, the one it is on now (or Thinking), its words as they are written, even beside, and a stop for that work alone. When it waits on a question, the question and its answers are there to press. Escape, the cross or a press elsewhere closes it; it goes with its work.
- **View all** at the end of the column opens every task on a board: [56-task-board.md](56-task-board.md).

In the daemon a `work` event gives the page every piece of work an assistant has in flight, whole each time, with the question it waits on, and the snapshot carries it. `GET /api/runs/:id/log` gives a run's steps and words so far, for a page opened after it began; `POST /api/runs/:id/stop` stops one run. In the page, `stage/work.ts` keeps the work and each run's steps and words from the run events, and `stage/Work.tsx` draws the column and the panel.

In the daemon: `runs/runner.ts` keeps runs by id, each with a slot (`<hatchling>` or `<hatchling>.b1`, `.b2`), and `runs/busy.ts` decides. `Runs.steer` gives a run more words; `meanwhile:<session>` in meta holds what runs beside did until their assistant's own memory hears it. `runs/topics.ts` keeps each conversation's topics in meta (`topics:<thread>`), each with its memory `topic:<run id>`. Status `paused` is a run put down. A `run` event from a run beside carries `beside: true`.

## One turn asking for several things

- A turn that asks for several separate things, none needing another, runs them at the same time. "A sleep tracker, a reading list and a page for my plants" is three runs.
- **The assistant decides, not you** (E16). It reads the turn, hands each part but one to the `beside` tool, then does the one left itself. Steps of one job, parts that build on each other, and parts that change the same page stay with it.
- Each part is a run beside: its own folder and memory, its reply said when it ends, landing through the gate by itself. It is told the whole turn and that the other parts are done elsewhere.
- There is always a place beside: every part runs at once.
- A part does not split again; a turn sent beside may. Only turns the owner asked in words split: not routines, reviews or messages between assistants.

In the daemon: the `beside` tool in `runs/tools.ts`, and `part` on a run's start in `runs/runner.ts`.

## The floor

Several assistants can be working. One at a time has the floor: the one the line talks to.

- **Only the one with the floor talks to you and moves your screen.** Its reply is said aloud and shown above the line. Its cards open the canvas and the view follows them.
- **Another that has something for you waits.** When an assistant without the floor says something to you, asks a question or places a card, its own creature comes to wait in the place by the line, small, turning about the one with the floor ([17-conversation.md](17-conversation.md), the cursor), with a pulsing accent dot. Not at home: there it is in the room. It is the same creature that works on screen, never a second picture of it in a circle (the owner, 2026-11-30). No text (E16). Up to three wait there (E18). Its row in the list of assistants has a dot.
- When Opal delegates work in the current thread, a card or file the helper places for that request opens on Opal’s behalf while Opal has the floor (E11, E16). Other helpers’ cards wait on the canvas until the owner turns to them.
- **Turning to it** gives it the floor: press its creature, pick it from the blob, or call it by name. It then says the last things it held, up to three, and shows the card it placed. The dot goes.
- **The floor stays** where you put it. Shutting the conversation does not give it back. Call Opal by name, or pick it, to return.
- A talk between several assistants has no floor: nothing is said aloud there.

### When a spoken request belongs elsewhere

With a helper on the floor, a clear mismatch prompts a spoken offer (E9, E10, E16). The helper says its own name, names the helper whose job fits, and offers to pass on the request and switch. The owner can also say “back to Opal”. When no single helper fits, the offer is to talk to Opal. A yes gives the suggested helper the floor and the original request. A no keeps the current helper. An unrelated reply continues the conversation. The offer belongs to this voice session and conversation.

GPT-Live uses the workspace’s helper jobs. Local speech checks the jobs with the configured decision service before starting work. Without a decision, an unambiguous module name can still suggest its keeper. Uncertain matches and ordinary follow-ups stay with the speaker.

## Calling by name

Any turn, typed or spoken, to any assistant, can call another.

- "Pip", "Hey Pip, go ahead", "switch to Pip", "back to Momo": the floor moves. Nothing is sent.
- "Pip, what did you find?", "Ask Pip where the report is": the floor moves and the rest is its turn.
- A name the owner gave is enough at the start of a turn. Heard one letter off, it still counts when the call is plain: the name alone, a comma after it, or "switch to".
- An assistant with no given name is called by its kind ("Tidier, ..."), and only with a plain call, since that is an ordinary word.
- A name in the middle of a sentence ("what did Pip find?") calls nobody.

With the ears on this computer the page reads the name from the turn (`stage/floor.ts`) and the voice says whoever has the floor. With GPT-Live the drawer calls `give_floor(hatchling)`, and passes `hatchling` to `ask_thinker` from then on. GPT-Live is one voice: it is told whose words it now carries.

## Not built

- Hands raised are kept in the page. A reload forgets them; what was said is still in that assistant's conversation.
- An assistant's cloud half that is waiting on you shows as an approval ([09-cloud-halves.md](09-cloud-halves.md)), not as a face.
