# 10 Maturity and growth

What this file decides: the maturity indicator, who sets it, and how the user steers growth. Serves E13 in [00-brief.md](00-brief.md).

## Why it exists

The first build of anything in Opal is thin on purpose. The user may have explained poorly, and building in phases saves tokens. Growth is how the workspace tells you, honestly, what each part is missing and what it could become, and how you tell it whether that is the right direction.

## What gets a marker

Every module and every assistant, Opal too. The workspace itself is a subject only while it holds a collection or a page outside every module: a workspace with nothing built is not reviewed. A small upward arrow beside the stage glyph marks a new Growth suggestion. It never shows a number.

**Growth opens from its subject.** There is no Growth entry in the rail or in search. An assistant's growth is in the window that opens when it is pressed: its glyph and stage name sit under its job, and the **Growth** tab of that window shows where it stands and what it could do next, with the count of ideas waiting on the tab. Its glyph on its row in the list the blob by the line opens leads to the same tab. A module's marker sits by its title on its open page and opens that module's growth.

In the room, a solid 3D arrow points up beside the helper’s head and follows it in flight. Pressing the helper or its arrow opens its Growth tab. Viewing Growth clears that subject’s arrow everywhere. The ideas stay available for later (E9, E13, E14, E16).

**The glyph is an orb growing**, not a workspace or a bird: a small orb, then a big one, then two orbiting each other, then a big orb with smaller ones round it, then a network of orbs. Line drawn in one colour, small orbs filled so they read at 16px. Drawn in `packages/blocks/src/core/stage-glyph.tsx`.

## Stages

Five stages, named as the glyph grows, see [13-open-decisions.md](13-open-decisions.md). The id in brackets is what is stored and what code uses; the name is what the owner and every agent read.

| Stage | Meaning for a module | Meaning for an assistant |
|---|---|---|
| Spark (`egg`) | Planned, not built | Requested, has not done anything yet |
| Orb (`hatched`) | Exists, minimal | Runs, with a narrow job |
| Pair (`fledgling`) | Useful, with known gaps | Reliable, results get used |
| Orbit (`flying`) | Covers what was asked | Works without supervision |
| Network (`soaring`) | Maintains and improves itself | Improves other parts of the workspace |

An assistant becomes an Orb the first time it does anything: says something, draws a card or starts a run. That first act triggers its first review, so the workspace in the room cracks open the moment Opal answers, not when an app exists.

## Signals

The review uses evidence the workspace already collects. Nothing here needs extra instrumentation by an assistant beyond the first item.

1. **Deferred work.** When an assistant builds less than it could, it must log each thing it left out: what, why, and a rough cost. This is a rule in [05-agent-runtime.md](05-agent-runtime.md).
2. **Missing blocks.** The "no block fits" log from [04-ui-library.md](04-ui-library.md).
3. **Use.** Views opened and never opened. Fields that are always empty. The same manual edit repeated. Searches with no result. Spoken questions the data could not answer.
4. **Health.** Checker fallbacks, failed runs, proposals the user rejected, data not refreshed for a long time.
5. **Intent.** The original ask, and what the user has said about the subject since.

A helper’s **Evolution** tab records generations of its working method, their parents, simulation results, real runs and reversals ([45-agent-context.md](45-agent-context.md)).

## The review

A dedicated assistant does the review. It runs locally, after each build and on a daily schedule, and on demand.

It works in two steps to keep cost low:

1. **Checklist.** Counted in code from the signals, with a typed-judgment model refining purpose fit for a built module. Seven dimensions, each scored 0 to 1: purpose fit, data completeness, views, ease of input, automation, freshness, reliability.
2. **Ideas.** Rules in code read ideas from the evidence at every review: they cost nothing. Then one look by the agent's model, over every subject at once, writes one or two ideas that fit what each subject is for. A subject is in the look once it has done something, when its checklist changed or it has no written idea waiting, and there is no look at all while the notes it would read are unchanged. Written ideas are kept until the next look replaces them.

The stage is computed from the scores by fixed thresholds in code. The same scores always give the same stage, and the detail view can show why.

### An assistant on the same seven

An assistant is scored on the same seven dimensions, shown under names that fit one:

| Dimension | Shown as | Read from |
|---|---|---|
| Purpose fit | Finishes | The share of its ended runs that finished, counted in full only after six finished runs. A run stopped or still going is not counted |
| Data completeness | Used | The share of its proposals the owner accepted |
| Views | Reach | Whether it reads anything, and whether it has a computer of its own or the internet |
| Ease of input | Taught | Notes kept for it, and a routine that says what to do |
| Automation | On its own | A routine with a time or a trigger. For Opal, also the helpers that run on their own |
| Freshness | Fresh | When it last ran or spoke |
| Reliability | Reliable | The share of its ended runs that did not fail |

Talking counts as doing something: Opal mostly talks.

### Always a way to grow

An assistant short of Network always has at least one idea open (the owner, 2026-12-03: a stage with nothing to do next is useless). The rules give one for each thing that holds it back: a first task, a run seen to the end, what makes it fail, proposals the owner declines, what it left for later, a schedule, notes on how the owner likes it done; for Opal a first build and a first helper. When none applies, it is offered its job again, or for Opal a look over the app for gaps.

What a helper logs as left for later is its own idea, shown with the helper and not with a module.

## Growth record

```ts
{
  subject,                       // module or hatchling id
  stage,
  scores: { purposeFit, dataCompleteness, views, inputEase, automation, freshness, reliability },
  missing: [{ what, evidence }],
  paths: [{
    id, title, why, unlocks,
    check,                       // model-written ideas supply the maturity evidence; built-in rules name it in code
    estTokens,
    needs: ["user-input" | "new-hatchling" | "cloud" | "new-block"],
    status: "suggested" | "approved" | "declined" | "built",
    task,                        // what is asked of whoever does it
    by: "chief" | "self"         // Chief builds it, or the hatchling does it itself
  }],
  reviewedAt, basedOn
}
```

Every `missing` item must cite evidence from the signals. No evidence, no item.

## Helper tasks in Mission Control

With one card, Helper growth fits its contents up to 240 px high. The card fills the shared row. On narrow windows the two stack at their own heights. With several cards, Helper growth is at most as tall as all card rows together, including the gaps. Long helper grids and task lists scroll inside the panel (E18).

The panel opens on a grid of helpers. Each tile shows the helper’s face, name and completed tasks out of its current growth tasks, with declined ideas left out. Choosing a helper shows its tasks beneath a pill that stays at the top as the list scrolls. Hovering over the pill brings back the grid. The pill also opens the grid by tap or keyboard (E9, E13).

Each suggested idea shows its title, the observed reason to act and a Run button. Resting on the row, focusing it with the keyboard or tapping its title shows the practical benefit, who will do the work, the instructions they will follow and what the maturity review measures. The overlay opens to the left of the panel beside the active row, or above or below the row when space is tight. An approved idea shows Working until its run finishes. A cloud idea waits for the result from the helper’s computer. Completion names the idea. If the run fails, the row gives the reason and Run becomes available again (E9, E13, E16, E18).

## The detail view

An assistant's Growth tab and a module's growth sheet show the same three parts, in this order. They keep where it stands and what to do next apart, because they are not the same thing:

- **Now.** The five stages, with the one reached.
- **Ideas**, headed by the stage they lead towards. What it is, why now, and what it needs. **How this helps** reveals the same benefit, work and maturity check as Mission Control (E13, E16). Two actions. **Build** approves it as a task for Opal; when the assistant can do it itself the button reads **Do it** and the assistant runs it, on its own computer if it has one. **Not this** declines it.
- **What the next stage takes.** One bar per dimension and one for the overall level. The bars that fall short of the next stage are marked, with a line at the level needed. This is read from the same thresholds that compute the stage, so it is always true. A subject with nothing built says so, never "Fully grown".

An idea is not a step to a stage. Building one changes the evidence, the review runs again, and the stage follows from the new scores. The view must never draw ideas as steps along the stage path.

There is no comment box. To change direction, the user talks to the assistant: **Talk** under its window, or on an idea, opens the conversation with the subject already named on the line. What the user says there reaches the next build directly.

## Rules

- The reviewer suggests. It never builds. Growth suggestions keep all cost estimates internal (E16).
- What the user says about a subject outranks every other signal in its next review and growth build.
- A declined path is not suggested again unless the evidence changes.
- An idea an assistant did itself is done when its run finishes. A run that stopped or failed puts the idea back.
- Approvals and declines are stored with the growth record, and what was said is in the conversation, so the reasoning behind the workspace's shape is never lost.
