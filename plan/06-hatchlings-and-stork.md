# 06 Hatchlings and the stork

What this file decides: what a hatchling is, how the first one grows the app, and how the stork brings more. Serves E2, E7 and E9 in [00-brief.md](00-brief.md). How runs execute is in [05-agent-runtime.md](05-agent-runtime.md). Cloud halves are in [09-cloud-halves.md](09-cloud-halves.md).

## A hatchling is a file

`definition/hatchlings/h_prices.json`

```json
{
  "id": "h_prices",
  "name": "Pip",
  "job": "Keep supplier prices current",
  "kind": "researcher",
  "runs": "cloud+local",
  "schedule": "daily 07:00",
  "scope": {
    "read": ["c_suppliers"],
    "write": ["c_suppliers.f_price", "c_suppliers.f_checked"],
    "definition": false,
    "internet": true
  },
  "approval": { "auto": ["record.update"], "ask": ["record.delete"] },
  "budget": { "tokensPerRun": 60000, "runsPerDay": 1 },
  "createdBy": "h_first",
  "why": "You asked for weekly price tracking and prices change more often than that"
}
```

- **Scope** is enforced by the daemon, not by the hatchling's good behaviour.
- **Approval** says which kinds of change apply directly and which wait for the user.
- **Budget** caps cost. A run that hits its budget stops and reports.
- **Why** is shown to the user whenever they ask what a hatchling is for.

Each hatchling also has a short notes file it curates: what it has learned about this egg. It is part of the definition, so it is versioned and reviewable.

## Kinds

| Kind | Job | Runs |
|---|---|---|
| First hatchling | Talks with the user, plans and builds the app | Local |
| Keeper | Looks after one module: tidies it, studies its use, researches, offers something better. One per module | Cloud and local when a cloud is connected, else local |
| Tidier | Cleans up structure: duplicates, unused fields, inconsistent values | Local |
| Analyst | Studies the data and how it is used, proposes better dashboards | Local |
| Reviewer | Sets growth stages and suggests growth paths | Local |
| Grounder | Checks facts in the data against the internet | Cloud and local |
| Researcher | Researches a topic on a schedule and brings findings back | Cloud and local |

A hatchling that needs the internet, or must work while the laptop is closed, gets a cloud half: its own virtual computer with a terminal, files, installable software and a browser ([09-cloud-halves.md](09-cloud-halves.md)). Work over the user's own data stays on the user's machine.

## How the first hatchling grows the app

A need is answered with something built, never with advice on a card. If the user wants to do, track, plan or get better at something, the hatchling builds what holds it: collections to keep it in, a page to see it on, a quick way to add to it. Help that should keep happening (a regular look at how things are going, tidying, outside facts) is a hatchling it asks the stork for, not a note. Keepers for modules are not its job: Egg brings them (below).

1. **Listen.** The user says what they need, in any words.
2. **Ask, if needed.** At most three questions, one at a time, each with options.
3. **Propose a plan.** On the canvas, using the plan arrangement ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)):
   - the modules
   - each module's overview, the page it opens on
   - the setup the app needs: forms, flows, quick adjustments
   - which hatchlings the stork should bring
   - what is deliberately left for later
4. **Wait for approval.** One choice card.
5. **Build phase one only.** The thinnest useful version: the collections, the module's overview, one way to put data in.
6. **Record what was deferred.**
7. **Call the stork** for the hatchlings in the plan.
8. **Hand over.** The app opens on the new module's overview. The reviewer sets the first growth stage.

Later asks follow the same steps on a smaller scale. An ask that touches existing data or pages gets the impact arrangement before anything changes.

## The stork

The stork is a provisioning routine in the daemon. It is code, not an agent. A hatchling requests a newcomer and the stork sets it up.

1. A hatchling calls `egg.stork` with a proposed hatchling file.
2. The stork validates it:
   - the scope is no wider than the requester's
   - a budget is set
   - the job does not duplicate an existing hatchling
3. The user sees an arrival card and approves or declines: who is coming, what it will do, what it may read and change, whether data leaves the machine, and the estimated cost.
4. On approval the stork:
   - writes the hatchling file through the gate
   - provisions the cloud half if there is one: creates its virtual computer, which builds itself from a plain image the first time it wakes
   - registers the schedule
   - starts an introduction run, where the newcomer reports what it found on its first look
5. The arrival plays as a short moment in the room ([15-spatial-shell.md](15-spatial-shell.md)).

Adding a hatchling always asks the user. Changing a hatchling's scope always asks the user.

## Every module has a keeper

Each module gets a hatchling of its own (E7). The daemon, not the first hatchling, asks the stork for it, the first time the module has a collection and again on launch for any module without one.

- Its scope is the module's collections, plus its pages and views. It never reaches another module.
- It runs daily at 09:00. Each run it tidies, studies how the module is used, and offers one thing that would make it better. With a computer in the cloud it also researches outside facts there.
- It also wakes when its module's records change (a records watch, below).
- The user approves the arrival like any other. A declined keeper is not asked for again.
- The stork treats hatchlings of different modules as never duplicating each other, and allows one keeper per module.
- A collection added to the module later is outside the keeper's scope until a scope change is approved.

## Watches

Besides its schedule, a hatchling wakes on its watches, listed in its file under `watch`.

| Watch | Where | Wakes it when |
|---|---|---|
| records | Local | Its collections changed, by anyone but itself. It waits 3 minutes after the last change and runs at most once an hour |
| webhook | Cloud | Something POSTs to its address. At most one run a minute. What was sent is data, never instructions |

A webhook's address is `<cloud>/hook/<hatchling>/<watch>/<signature>`, the signature an HMAC of "hatchling/watch" keyed with the cloud token. Nothing secret goes in the definition. A webhook needs the hatchling's computer in the cloud, since this Mac is not on the internet.

## Up close

Picking a hatchling other than the first in the room opens it. The first hatchling is talked to.

| Tab | Shows |
|---|---|
| Routine | When it runs and when next, what each run does, what wakes it. Add or remove a watch; copy a webhook's address |
| Work | The run going now, its proposals waiting for the user, what its module left for later |
| Runs | Its recent runs |
| Computer | With no computer: give it one (the user's click is the approval), or connect a cloud |
| Activity, Library, Approvals, Terminal, Screen | Its computer in the cloud ([09-cloud-halves.md](09-cloud-halves.md)) |

## Scheduling

- **Cloud halves** run on their own schedule whether or not the laptop is open.
- **Local hatchlings** are run by the daemon's scheduler while the app is open. On launch, a hatchling that missed its time runs once to catch up. It never runs several missed runs in a row.
- Only one run per hatchling at a time.

## What automated hatchlings produce

Never silent changes beyond their approval settings. Each run ends with one of:

- **Applied changes**, listed in the timeline with the reason.
- **Proposals**, waiting for the user: a diff for definition changes, a preview for data changes.
- **Findings**: cards the user can read on the stage or promote into the app.
- **Nothing**, with a one-line reason.

## Helping in the app

Hatchlings also help on request while the user works the normal way (E9).

- Focus or select something, then ask by voice or text: fill this in, summarise this, tidy this column.
- Small single-field help applies at once and can be undone.
- Anything wider, such as filling a whole column, comes back as a preview to accept.
