# 26 Several at once: a turn while it works, several things in one turn, the floor, calling by name

What this file decides: what happens when you ask for something while a hatchling is working, or ask for several things in one turn, how several hatchlings share your attention, and how you turn from one to another. Serves E9, E10, E11 and E16 in [00-brief.md](00-brief.md). Runs are in [05-agent-runtime.md](05-agent-runtime.md), conversations in [17-conversation.md](17-conversation.md).

## A turn while the hatchling works

You never have to wait for a hatchling to finish before saying the next thing. A turn that arrives while its hatchling is working does one of three things to that work.

| Outcome | When | What happens |
|---|---|---|
| Stop | You correct, replace or cancel the work, or change your mind | The work ends. The new turn takes its place, in the same memory |
| Pause | The new turn is separate but has to come first: quick, urgent, or the work depends on it | The work is put down where it is. The new turn runs. When it ends, the work is picked up again, told what happened meanwhile |
| Beside | The new turn is separate and neither needs the other | Both go on at the same time |

- **The hatchling decides, not you** (E16). Nothing is asked. A judge reads the work in flight and the new words and picks one ([05-agent-runtime.md](05-agent-runtime.md)). It has two seconds and must be at least 0.55 sure.
- **Without a judge, the words decide.** A turn that opens by refusing ("no", "stop", "wait", "actually", "instead", "never mind") stops. One that asks to go first ("first", "hold on", "quickly", "before you go on") pauses. Anything else runs beside.
- **Talking over a reply is steering.** With no judge, a turn spoken over a reply that was being said stops it, as in [25-local-ears.md](25-local-ears.md), unless its words ask to go first.
- **A run waiting on a question** takes the new words as its answer: stop, then the same memory goes on.
- The same rule holds for typed turns, spoken turns, and work the voice's drawer hands over with `ask_thinker`.
- **The stop button** ends everything that hatchling has in flight.

## Runs beside the hatchling's own

- A hatchling has one run of its own, and up to two beside it. A fourth turn waits for a place.
- A run beside has **its own folder and its own memory**, for that one job. It starts with a clear head, so it is given the work in flight and the last eight things said. Its memory is dropped when it ends.
- Its words are not shown as they are written, so two replies never mix. They land in the conversation when it ends, and are said then.
- A run put down keeps its folder untouched. The turn that interrupted it runs beside, so nothing of the first is lost.
- While work is put down, any further turn runs beside: there is nothing in flight to end.
- Work that nobody asked for in words (routines, reviews, messages between hatchlings) still waits until the hatchling has nothing in flight.
- Each run lands through the gate by itself. Two that changed the same file meet as a conflict, which the gate already holds for the owner ([11-git-and-history.md](11-git-and-history.md)).
- A question belongs to the run that asked it. Another run ending does not take it away.

In the daemon: `runs/runner.ts` keeps runs by id, each with a slot (`<hatchling>` or `<hatchling>.b1`, `.b2`), and `runs/busy.ts` decides. Status `paused` is a run put down. A `run` event from a run beside carries `beside: true`.

## One turn asking for several things

- A turn that asks for several separate things, none needing another, runs them at the same time. "A sleep tracker, a reading list and a page for my plants" is three runs.
- **The hatchling decides, not you** (E16). It reads the turn, hands each part but one to the `beside` tool, then does the one left itself. Steps of one job, parts that build on each other, and parts that change the same page stay with it.
- Each part is a run beside: its own folder and memory, its reply said when it ends, landing through the gate by itself. It is told the whole turn and that the other parts are done elsewhere.
- The same places hold: two beside. A part with no place free is done by the hatchling after its own.
- A part does not split again. Only turns the owner asked in words split: not routines, reviews or messages between hatchlings.

In the daemon: the `beside` tool in `runs/tools.ts`, and `part` on a run's start in `runs/runner.ts`.

## The floor

Several hatchlings can be working. One at a time has the floor: the one the line talks to.

- **Only the one with the floor talks to you and moves your screen.** Its reply is said aloud and shown above the line. Its cards open the canvas and the view follows them.
- **Another that has something for you waits.** When a hatchling without the floor says something to you, asks a question or places a card, its face appears above the blob by the line, ringed in the accent and pulsing. No text (E16). Up to three faces show (E18). Its row in the list of hatchlings has a dot.
- What it placed is on the canvas already. The canvas is not opened and the view is not moved.
- **Turning to it** gives it the floor: press its face, pick it from the blob, or call it by name. It then says the last things it held, up to three, and shows the card it placed. The face goes.
- **The floor stays** where you put it. Shutting the conversation does not give it back. Call the first hatchling by name, or pick it, to return.
- A talk between several hatchlings has no floor: nothing is said aloud there.

## Calling by name

Any turn, typed or spoken, to any hatchling, can call another.

- "Pip", "Hey Pip, go ahead", "switch to Pip", "back to Momo": the floor moves. Nothing is sent.
- "Pip, what did you find?", "Ask Pip where the report is": the floor moves and the rest is its turn.
- A name the owner gave is enough at the start of a turn. Heard one letter off, it still counts when the call is plain: the name alone, a comma after it, or "switch to".
- A hatchling with no given name is called by its kind ("Tidier, ..."), and only with a plain call, since that is an ordinary word.
- A name in the middle of a sentence ("what did Pip find?") calls nobody.

With the ears on this computer the page reads the name from the turn (`stage/floor.ts`) and the voice says whoever has the floor. With GPT-Live the drawer calls `give_floor(hatchling)`, and passes `hatchling` to `ask_thinker` from then on. GPT-Live is one voice: it is told whose words it now carries.

## Not built

- Hands raised are kept in the page. A reload forgets them; what was said is still in that hatchling's conversation.
- A hatchling's cloud half that is waiting on you shows as an approval ([09-cloud-halves.md](09-cloud-halves.md)), not as a face.
