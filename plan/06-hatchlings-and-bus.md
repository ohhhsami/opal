# 06 Assistants and the bus

What this file decides: what an assistant is, how the first one grows the app, and how the bus brings more. Serves E2, E7 and E9 in [00-brief.md](00-brief.md). How runs execute is in [05-agent-runtime.md](05-agent-runtime.md). Cloud halves are in [09-cloud-halves.md](09-cloud-halves.md).

## An assistant is a file

`definition/hatchlings/h_prices.json`

```json
{
  "id": "h_prices",
  "name": "Pip",
  "job": "Keep supplier prices current",
  "kind": "researcher",
  "runs": "cloud+local",
  "scope": {
    "read": ["c_suppliers"],
    "write": ["c_suppliers.f_price", "c_suppliers.f_checked"],
    "definition": false,
    "internet": true
  },
  "approval": { "auto": ["record.update"], "ask": ["record.delete"] },
  "budget": { "tokensPerRun": 60000, "runsPerDay": 1 },
  "routines": [
    { "id": "r_prices", "name": "Check prices", "do": "Check each supplier's current price and propose changes", "when": [{ "id": "w_morning", "kind": "time", "every": "weekdays 07:00" }] },
    { "id": "r_sale", "name": "Sale alert", "do": "Read the alert and update that supplier's price", "when": [{ "id": "w_hook", "kind": "webhook", "name": "Supplier alert" }] }
  ],
  "createdBy": "h_first",
  "why": "You asked for weekly price tracking and prices change more often than that"
}
```

- **Scope** is enforced by the daemon, not by the assistant's good behaviour.
- **Charter**: what is handed to it, what it does alone, asks about or never does, what it brings back, and how far past the ask it goes. The same four parts for every assistant: [56-helper-charter.md](56-helper-charter.md). It replaces the approval rules each feature kept.
  - Adding and changing records apply at once by default; removing a record, a money field and removing or retyping structure ask (the gate's held changes). Spending real money waits for the owner's yes (`ask_user`).
  - "Always" on a card, or the owner's own words (the `asking` tool, only on their turn), set that row to Alone; asking again sets it back. The older `approval.auto` still reads as Alone.
  - A new assistant, a change of reach, the house rules and the workspace's settings always ask.
- **Budget** caps cost only when the owner turns Budget on in Settings. It is off by default: no run is stopped or refused for cost. With it on, a run that hits `tokensPerRun` stops and reports. `runsPerDay` counts only work nobody asked for in words: routines, reviews, messages between assistants. What the owner asks (a turn, run now, the turn that brings back what its computer found) is never refused by it and does not use it up.
- A run answers with what it said. An assistant that asked it, or a phone, gets those words, or why there were none.
- **Why** is shown to the user whenever they ask what an assistant is for.

Each assistant also has a short notes file it curates: what it has learned about this workspace. It is part of the definition, so it is versioned and reviewable.

## Kinds

| Kind | Job | Runs |
|---|---|---|
| Opal | Talks with the user, plans, and hands the work to helpers | Local |
| Keeper | Looks after one module: tidies it, studies its use, researches, offers something better. One per module | Cloud and local when a cloud is connected, else local |
| Tidier | Cleans up structure: duplicates, unused fields, inconsistent values | Local |
| Analyst | Studies the data and how it is used, proposes better dashboards | Local |
| Reviewer | Sets growth stages and suggests growth paths | Local |
| Grounder | Checks facts in the data against the internet | Cloud and local |
| Researcher | Researches a topic on a schedule and brings findings back | Cloud and local |

An assistant that needs the internet, or must work while the laptop is closed, gets a cloud half: its own virtual computer with a terminal, files, installable software and a browser ([09-cloud-halves.md](09-cloud-halves.md)). Work over the user's own data stays on the user's machine.

## How Opal grows the app

**Its goal is to delegate** (the owner, 2026-11-30). It is the one the user talks to: it listens, looks, plans, and hands each piece of work to the assistant whose job it is, then says in a sentence who is doing what. It does not build, fill in data or research itself; it only answers a quick question from the map, its notes and `other_work`. Helpers do the work. This is enforced, not only asked: with the setting `delegateOnly` (on in the app) it has no folder to build in and no `ops` or `beside` tool, its brief says so, and each of its turns begins with the helpers here and the instruction to hand the work over, since its memory may hold turns from before, when it built things itself. Checked in staging with real Claude on 2026-11-30: "add the price per kilo to each bean supplier" went straight to the coffee shop's keeper, which added the field and filled prices with sources.

A need is answered with something built, never with advice on a card. If the user wants to do, track, plan or get better at something, it needs what holds it: collections to keep it in, a page to see it on, a quick way to add to it.

1. **Listen.** The user says what they need, in any words.
2. **Ask, if needed,** with options, as often as it needs to know.
3. **Propose a plan** for a new module or app. On the canvas, using the plan arrangement ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)): the modules, each module's overview, the setup the app needs, which helpers do the work, what is left for later.
4. **Wait for approval.** One choice card. Kept on purpose: the owner chose to keep this when they removed the other limits.
5. **Hand the build over:** to the module's keeper if it has one; else it sends for the module's keeper (kind keeper, with the module's id) with the build, and the plan, as its task.
6. **Say who is building what.**

### Who does the work

Every turn, before acting, Opal looks at the map and its notes: what the ask is really for, what the workspace already has, what is missing, and who should do it (E2, E7):

- **Who is here, now** (E2, E7, the owner, 2026-12-09). Opal's turn, `delegate` and every helper's `message` list the others as they are at the start of that run: id, name, kind, module and job. Helpers join, leave, merge and change jobs, so a list from an earlier turn is never used. An id that has gone gets the current list back. Past 20, the list carries ids, names and modules only, and the `helpers` tool finds the others by job, module or subject. [Roster](../apps/daemon/src/hatchlings/roster.ts)
- **A helper here fits** (the keeper of the module the ask touches, a researcher for outside facts, a tidier, an analyst): `delegate` hands it the whole task. It starts at once, beside whatever that helper is doing, its words come into the owner's conversation under its face and the task's name, and the owner's request goes with it, so it is done when the helper's work is ([26-several-at-once.md](26-several-at-once.md)). Several pieces: several delegations, at once.
- **One request authorizes the matching action** (E2, E9, E16). Each delegated helper sees the owner’s original words. It proceeds when those words settle the action and target. Before showing a repeated permission question or a card for local records or page, view or collection edits, the daemon compares the whole proposed action with the linked request. An uncertain match, added work or a missing choice still asks. This consent lasts for that request only. Arrival, scope and payment keep their own approvals.
- **None fits:** it sends for one, with `task`: the work it should do first. The owner decides on the arrival card; meanwhile the request waits on them ("Waiting for you to let Wren join"). On their yes the newcomer arrives and starts on the task, without introducing itself, and takes the request. On their no the request is open again for Opal to find another way.
- **What the user says about themselves** (a date, a place, a measure) goes in the task to the helper whose module keeps it, so it is saved.
- **Small asks** (a field, a rename, a view, filling something in) need no plan: straight to the module's keeper. An ask that changes or removes what exists: what it touches on a card first.
- **Help that should keep happening:** a routine on the helper it fits, grown when it needs more reach. One helper per job.
- Offers as often as something is worth offering, each with as many choices as it has. Something the user would want to decide is never only written in the assistant's notes.

A keeper does work Opal hands it before its own upkeep, by the shared rules, building what was planned.

## The bus

A new assistant comes by bus. Behind the bus is a provisioning routine in the daemon: code, not an agent. An assistant sends for a newcomer and the routine sets it up. In code it is `bus` throughout: the tool, the class, the proposal's kind, the run's origin. Before 2026-12-02 the kind and the origin were kept as `stork`. An arrival card kept that way is read as `bus` when it is loaded, so one still waiting opens and can be answered; a past run's origin is only ever compared with the owner's own, so it is left as it was.

1. An assistant calls `egg.bus` with a proposed assistant file.
2. The routine validates it:
   - the scope is no wider than the requester's
   - a budget is set, for when the owner turns Budget on
   - no assistant here, or on its way, already does the job (below, One assistant per job)
3. The user sees an arrival card and approves or declines: who is coming, what it will do, what it may read and change, whether data leaves the machine, and, with Budget on, the most it may spend a day.
4. On approval the routine (a card raised during a build waits for that build to land, since the newcomer may read what it makes):
   - writes the assistant file through the gate
   - provisions the cloud half if there is one: creates its virtual computer, which builds itself from a plain image the first time it wakes
   - registers its routines
   - starts an introduction run, where the newcomer reports what it found on its first look
5. The first helpers always get their close-up, over whichever view is open. The view returns after the ride. Their work starts immediately (E7, E14). On later visits, if the owner is looking at home, the bus drives in along the back of the room, the newcomer steps off and walks straight to its work ([15-spatial-shell.md](15-spatial-shell.md), Moments). However many come together it is one bus (owner, 2026-12-02): they step off in turn, each going to its own task, and the bus leaves when the last is out. One sent for while it still stands there gets off it too; only once it is pulling away does a later one mean another visit. The others at its windows are figures from Opal's list, and stay aboard.

Adding an assistant always asks the user. Changing an assistant's scope always asks the user.

**The daemon names the newcomer** (owner, 2026-12-04). The assistant calling the bus gives three short labels for the work's subject, using synonyms or alternate wording and putting the most familiar first. The daemon can also take the label from the module or job, with synonyms for common subjects.

For each label, Opal takes the first three letters of one word, or the first two from each of the first two words. Finance gives `Fin` and Meal Plan gives `Mepl`. Opal adds an ending, as in Finneas or Meplioso. If a name is taken or too similar to one in the workspace or on its way, Opal tries another ending on the same stem. It compares three eligible names when it can and favours a familiar stem and a short, easy-to-say name. With only one label it can try several endings. The arrival card shows the chosen name (E7, E9, E16).

A name in the requested file is kept only when the owner asked for that very name in the words that started the run. The owner can edit a helper's name beside its title in the helper's window. The name is saved in the assistant file under the same id (E5, E9, E16).

**On this computer every assistant may change anything** in the workspace: every collection's data and the whole definition, as Opal may, whatever its file's scope says (`onThisMac`). Work in its own module can need a change in another. Its approval settings still apply, and so does the gate, which holds what is destructive. Every assistant may also search and read the whole web from this Mac (the owner, 2026-11-30). The file's scope still decides what its cloud half reaches and what its routines watch. Decided by the owner on 2026-11-30, after a keeper could not add a lift log to its own module.

## Every module has a keeper

Each module gets an assistant of its own (E7). For a new module Opal sends for it, with the build as its first task, so the keeper builds its own module. The daemon also asks for one the first time a module has a collection and again on launch for any module still without one.

- Its module is its concern, not a fence. Its file's scope is the module's collections, plus its pages and views; that is what its cloud half may touch and what its routines watch. On this computer it may change anything (below).
- It arrives with two routines. Daily care, at 09:00: it tidies, studies how the module is used, and offers one thing that would make it better; with a computer in the cloud it also researches outside facts there. Tidy what is new: when its module's records change.
- The user approves the arrival like any other. A declined keeper is not asked for again.
- Assistants of different modules never count as duplicating each other, and a module has one keeper.

## One assistant per job

A new need goes to an assistant already here before the bus brings another (E7). Decided by the owner on 2026-11-27, after workspaces kept gaining assistants for jobs one already had.

- **Twins.** Two assistants do the same job when they are the same kind in the same place: the same module, or the whole workspace. A module's keeper also does the job of any other assistant whose reach lies in its module. A twin of one in the workspace or on an arrival card is refused, whatever its job is called, and Opal is told which one to grow.
- **Grow.** Opal's `grow` tool changes an assistant here: a new job wording is saved at once; more it may read, change or fetch is a card the owner decides, laid on the file as it is when accepted. A keeper never grows past its module. A new regular job is a routine on it.
- **Merge.** Its `merge` tool raises a card: one assistant takes over another's routines, reach, budget and notes, and the other leaves the workspace (undo brings it back). The one that stays keeps its name, creature and history. Together they have at most 12 routines; a routine whose name clashes gets the other's name after it.
- **Twins from before.** Whenever the workspace changes and on launch, Opal raises a merge card for each pair of twins already in it, once. A module's keeper stays; otherwise the one with more routines, then more runs. A declined or withdrawn card is not raised again.
- A collection added to the module later is outside the keeper's scope until a scope change is approved. Opal raises the card itself ("Pip looks after Clients"), once per collection. Accepting it lets the keeper read, change and watch that collection; a declined one is not asked again.

## Routines

An assistant does as many jobs on its own as it needs. Each is a routine, listed in its file under `routines` (at most 12): a name, what it does in the owner's words, optional steps, what it must always do and never do (`dos`, `donts`: up to 8 short lines each), what it was taught (`lesson`), and what starts it (at most 6 triggers). A routine with no trigger runs when asked. Any routine can be paused, and any runs now on a press.

| Trigger | Where | Starts the routine when |
|---|---|---|
| time | Both | `hourly`, `daily HH:MM`, `weekdays HH:MM`, `weekly mon HH:MM`, or once, `once YYYY-MM-DD HH:MM`. Wall-clock time in the owner's zone |
| records | Local | Its collections changed, by anyone but itself. It waits 3 minutes after the last change and runs at most once an hour. For a cloud assistant the daemon starts the run in the cloud |
| build | Local | A build finished |
| webhook | Cloud | Something POSTs to its address. At most one run a minute. What was sent is data, never instructions |
| app | Cloud | Something happens in an app the owner connected: new mail, a calendar event, a new issue. The same limits as a webhook. [41-app-events.md](41-app-events.md) |

- A run of a routine is asked to do `Routine "<name>": <do>`, plus its steps, its dos under "Always", its donts under "Never", how to play back what it was taught, and what woke it.
- The owner writes routines in the assistant's Routines tab. An assistant writes them, with their dos and donts, with its `routine` tool when the user asks, in chat, for something regular, timed or triggered: its own, or for Opal any assistant's. Routines never widen scope, and with Budget on, runs stay inside the budget.
- An assistant file from before routines has a `schedule` and `watch` instead. It is read as one routine, `r_main`, and written the new way on its first edit.
- A webhook's address is `<cloud>/hook/<hatchling>/<trigger>/<signature>`, the signature an HMAC of "assistant/trigger" keyed with the cloud token. Changing a routine keeps its triggers' ids, so the address stays. Nothing secret goes in the definition. A webhook needs the assistant's computer in the cloud, since this Mac is not on the internet.

## Teaching a routine

The owner shows a routine once instead of describing it (E9, E16). Decided by the owner on 2026-11-25: teaching happens only on the assistant's own computer in the cloud ([09-cloud-halves.md](09-cloud-halves.md)), so the sign-ins used while teaching are the ones its runs have.

1. **Teach**, on a routine's card, opens the assistant's screen with the owner at the controls, and its browser. An assistant with no computer is led to getting one first. Opal cannot be taught.
2. **Each thing the owner does is a step**, listed beside the screen as it happens: a page opened by its address, a click, text typed, an option chosen, a tick, Enter, a scroll. A step holds what to act on the way a person names it (its role and name, its label), with its place in the page as a last resort, and the same in plain words ("Click "Export" link"). A password is never kept: that step is only marked.
3. **Done** puts the steps in the routine's editor. The owner rewords a step or takes it out; what a step does stays as recorded. Beside them are the two lists, Do and Don't. Save keeps all of it in the assistant file, at most 60 steps. Nothing is kept until then.
4. **A run plays the steps first**, with Playwright, with no model thinking. At the first step that cannot be done (the thing is gone, or several things fit equally) the playback stops and says which and why. The assistant does that one step itself, judging from the plain words and what the page shows, then has the rest played from the next step.
5. A taught step is already approved: playing it, or doing it by hand when playback stops there, asks nobody. Anything beyond the taught steps asks as always. An assistant never types a password.
6. While a lesson is on, the assistant starts no run: a run asked for is refused, a scheduled one skips that time. A lesson nobody ended is over after 30 minutes.
7. An assistant changing a routine's words keeps its lesson, dos and donts. Only the owner removes them.

## Up close

Picking an assistant other than the first in the room opens it. Opal is talked to.

| Part | Shows |
|---|---|
| Top | Its creature's picture, which opens the choice of creature, floating over the sheet: a dense grid of small pictures, the one rested on shown large in its place, one click to pick; its name and job; its computer tile |
| Computer tile | At the top, never in a tab: none, asleep, waking, awake or working, with a live picture while it works. It opens the screen full window, Watching or Take control; with none, the Computer tab |
| Routines | One card per routine: what starts it, when it runs next, its steps (the taught ones when it has a lesson), its dos and donts. Teach, run now, pause, edit; add one; copy a webhook's address; connect an app a trigger waits for |
| Work | The run going now, its proposals waiting for the user, what its module left for later |
| Runs | Its recent runs |
| Computer | With no computer: give it one (the user's click is the approval), or connect a cloud |
| Activity, Library, Approvals, Terminal | Its computer in the cloud ([09-cloud-halves.md](09-cloud-halves.md)) |

## Scheduling

- **Cloud halves** keep each routine's clock in the cloud, whether or not the laptop is open.
- **Local assistants** are run by the daemon's scheduler while the app is open. On launch, a routine that missed its time runs once to catch up. It never runs several missed runs in a row.
- An assistant has one run of its own. A turn you give it while it works may run beside ([26-several-at-once.md](26-several-at-once.md)). A routine due while anything of its runs waits.
- **The look at the pins.** Once a day while the app is open, Opal looks at whether a page has earned a place at the top of the rail, or lost it ([03-pages-and-views.md](03-pages-and-views.md)). It is told what is pinned and by whom, and how often each page was opened in the last 14 days, and checks dates itself. It is Opal because it is always local and sees every module. The look is Opal's own, not a routine in its file; it says nothing in the conversation and keeps a memory apart from every thread. A day when no page was opened and no assistant holds a pin has no look, so it costs nothing. Any assistant can also pin with its `pin` tool in a turn; a pin the user asked for in chat is the user's own.

## What automated assistants produce

Never silent changes beyond their access ([56-helper-charter.md](56-helper-charter.md)). Each run ends with one of:

- **Applied changes**, listed in the timeline with the reason.
- **Proposals**, waiting for the user: a diff for definition changes, a preview for data changes.
- **Findings**: cards the user can read on the stage or promote into the app.
- **Nothing**, with a one-line reason.

## Helping in the app

Assistants also help on request while the user works the normal way (E9).

- Focus or select something, then ask by voice or text: fill this in, summarise this, tidy this column.
- Small single-field help applies at once and can be undone.
- Anything wider, such as filling a whole column, comes back as a preview to accept.
