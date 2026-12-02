# 10 Maturity and growth

What this file decides: the maturity indicator, who sets it, and how the user steers growth. Serves E13 in [00-brief.md](00-brief.md).

## Why it exists

The first build of anything in Egg is thin on purpose. The user may have explained poorly, and building in phases saves tokens. Growth is how the egg tells you, honestly, what each part is missing and what it could become, and how you tell it whether that is the right direction.

## What gets a marker

Every module and every hatchling. A marker is small: a stage glyph, plus a dot when there is a new suggestion. It never shows a number.

A module's marker sits by its name on its home tile and on its open page. A hatchling's sits on its row in the list the blob by the line opens. Growth in search opens the egg's own view when it has one, else the first hatchling's.

## Stages

Five stages. Names are a proposal, see [13-open-decisions.md](13-open-decisions.md).

| Stage | Meaning for a module | Meaning for a hatchling |
|---|---|---|
| Egg | Planned, not built | Requested, has not done anything yet |
| Hatched | Exists, minimal | Runs, with a narrow job |
| Fledgling | Useful, with known gaps | Reliable, results get used |
| Flying | Covers what was asked | Works without supervision |
| Soaring | Maintains and improves itself | Improves other parts of the egg |

A hatchling hatches the first time it does anything: says something, draws a card or starts a run. That first act triggers its first review, so the egg in the room cracks open the moment the first hatchling answers, not when an app exists.

## Signals

The review uses evidence the egg already collects. Nothing here needs extra instrumentation by a hatchling beyond the first item.

1. **Deferred work.** When a hatchling builds less than it could, it must log each thing it left out: what, why, and a rough cost. This is a rule in [05-agent-runtime.md](05-agent-runtime.md).
2. **Missing blocks.** The "no block fits" log from [04-ui-library.md](04-ui-library.md).
3. **Use.** Views opened and never opened. Fields that are always empty. The same manual edit repeated. Searches with no result. Spoken questions the data could not answer.
4. **Health.** Checker fallbacks, failed runs, proposals the user rejected, data not refreshed for a long time.
5. **Intent.** The original ask, and what the user has said about the subject since.

## The review

A dedicated hatchling does the review. It runs locally, after each build and on a daily schedule, and on demand.

It works in two steps to keep cost low:

1. **Checklist.** A typed-judgment model answers a fixed list of questions per subject from a small summary of the signals. Seven dimensions, each scored 0 to 1: purpose fit, data completeness, views, ease of input, automation, freshness, reliability.
2. **Paths.** Only if the checklist answers changed since the last review does a large model write or revise the growth paths.

The stage is computed from the scores by fixed thresholds in code. The same scores always give the same stage, and the detail view can show why.

## Growth record

```ts
{
  subject,                       // module or hatchling id
  stage,
  scores: { purposeFit, dataCompleteness, views, inputEase, automation, freshness, reliability },
  missing: [{ what, evidence }],
  paths: [{
    id, title, why, unlocks,
    estTokens,
    needs: ["user-input" | "new-hatchling" | "cloud" | "new-block"],
    status: "suggested" | "approved" | "declined" | "built"
  }],
  reviewedAt, basedOn
}
```

Every `missing` item must cite evidence from the signals. No evidence, no item.

## The detail view

Clicking a marker opens the growth view for that subject. It keeps two things apart, because they are not the same thing:

- **Now.** The five stages, with the one reached.
- **What the next stage takes.** One bar per dimension and one for the overall level. The bars that fall short of the next stage are marked, with a line at the level needed. This is read from the same thresholds that compute the stage, so it is always true.
- **Ideas.** What the reviewer suggests building: what it is, why, what it needs, and the estimated cost. Two actions: **Build** approves it as a task for the first hatchling, **Not this** declines it.

An idea is not a step to a stage. Building one changes the evidence, the review runs again, and the stage follows from the new scores. The view must never draw ideas as steps along the stage path.

There is no comment box. To change direction, the user talks to the hatchling: **Talk** on the view, or on an idea, opens the conversation with the subject already named on the line. What the user says there reaches the next build directly.

## Rules

- The reviewer suggests. It never builds. Growth costs tokens, and the user sees the estimate before approving.
- What the user says about a subject outranks every other signal in the next review and in the next build.
- A declined path is not suggested again unless the evidence changes.
- Approvals and declines are stored with the growth record, and what was said is in the conversation, so the reasoning behind the egg's shape is never lost.
