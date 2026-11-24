# 10 Maturity and growth

What this file decides: the maturity indicator, who sets it, and how the user steers growth. Serves E13 in [00-brief.md](00-brief.md).

## Why it exists

The first build of anything in Egg is thin on purpose. The user may have explained poorly, and building in phases saves tokens. Growth is how the egg tells you, honestly, what each part is missing and what it could become, and how you tell it whether that is the right direction.

## What gets a marker

Every module and every hatchling. A marker is small: a stage glyph, plus a dot when there is a new suggestion. It never shows a number.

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
5. **Intent.** The original ask, and every growth comment since.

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

Clicking a marker opens the growth view for that subject. It is the one deliberately playful place in the app.

- A path map: the stages reached, what each unlocked, and the branches ahead.
- Each branch is a card: what it grows into, why the reviewer thinks so, what it needs, and the estimated cost.
- Three actions on a card:
  - **Grow this.** Approves the path. It becomes a build task for the first hatchling.
  - **Not this.** Declines it.
  - **Comment.** Typed or spoken: "this is the wrong direction, I actually need...".
- A comment box for the subject as a whole, for correcting what it is for.

## Rules

- The reviewer suggests. It never builds. Growth costs tokens, and the user sees the estimate before approving.
- User comments outrank every other signal in the next review and in the next build.
- A declined path is not suggested again unless the evidence changes.
- Comments, approvals and declines are stored with the growth record, so the reasoning behind the egg's shape is never lost.
