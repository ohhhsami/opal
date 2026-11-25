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
| Tidier | Cleans up structure: duplicates, unused fields, inconsistent values | Local |
| Analyst | Studies the data and how it is used, proposes better dashboards | Local |
| Reviewer | Sets growth stages and suggests growth paths | Local |
| Grounder | Checks facts in the data against the internet | Cloud and local |
| Researcher | Researches a topic on a schedule and brings findings back | Cloud and local |

A hatchling that needs the internet, or must work while the laptop is closed, gets a cloud half: its own virtual computer with a terminal, files, installable software and a browser ([09-cloud-halves.md](09-cloud-halves.md)). Work over the user's own data stays on the user's machine.

## How the first hatchling grows the app

A need is answered with something built, never with advice on a card. If the user wants to do, track, plan or get better at something, the hatchling builds what holds it: collections to keep it in, a page to see it on, a quick way to add to it. Help that should keep happening (a regular look at how things are going, tidying, outside facts) is a hatchling it asks the stork for, not a note. When a module is built, the first hatchling asks the stork for a hatchling that looks after it: an analyst that reviews it on a schedule. The user approves every arrival. It runs on this computer unless a cloud is connected; its own virtual computer needs the cloud worker deployed ([09-cloud-halves.md](09-cloud-halves.md)).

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
