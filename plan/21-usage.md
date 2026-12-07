# 21 Usage

What this file decides: how Opal keeps count of the tokens and voice time it uses, what they cost, and how the owner sees it. Serves E1, E16, E18.

## The ledger

One table in the workspace's database, `spend`. Every use of a model writes a row: when, what it went on, which assistant, which module, the run, the model, the tokens (input, output, cache read, cache write), seconds for the voice, the cost in US dollars, and who pays.

| Who writes | When | What it is counted as |
|---|---|---|
| A run | When it ends, however it ends | `build` if its change merged, `think` if it changed nothing (an answer, or cards on the canvas), `routine` when a schedule or the owner's "run now" started it, `review` for growth reviews and a new assistant's first look |
| The voice | From the page, about every 15 seconds of use and when it stops | `voice`, in seconds |
| The drawer | From the page, once per response of the model behind the voice | `canvas` |
| A phone call | From the daemon, when the call has ended: it reads the worker's count of the call's seconds and its helper's tokens. One row each per call, written again and never twice ([40-calls.md](40-calls.md)) | `voice` |
| The judge | Each request | `check` |
| A cloud half | Each time its inbox is pulled, as one row per day that is written again | `cloud` |

The voice and its drawer run in the page, so the page reports them to `POST /api/spend`. The daemon sets the price: the page never names one.

## Who pays

Each row is `plan` or `key`.

- `plan`: a subscription covered it. Nothing is charged per token, so the cost is what the API would have asked at list price. Claude signed in through the CLI is `plan`. So is an ACP agent, whose account Opal cannot see, and a cloud half on the subscription token or on a sign-in made on its machine.
- `key`: an API key was charged. The voice, the drawer and the judge always are, except the voice through Codex on the ChatGPT sign-in, which is the plan's. Claude is, when the agent reports an API key as its source.

The two are never added together without saying so: the sheet shows "Paid" and "Plan, at API rates" as separate figures beside the total.

## The cost

1. The agent's own figure, when it gives one. Claude reports a cost per model for each call, and so do some ACP agents.
2. Otherwise the list price of the model, from the table in `apps/daemon/src/spend/prices.ts`.
3. Otherwise none. The tokens are counted and shown as unpriced. A cost is never guessed.

The voice is billed by the second: five cents a minute conversing, two standing by. The page tells the two apart by the session's state when the seconds arrive.

An ACP agent's turn is written from the count it answers the prompt with (ACP's `usage`, still experimental): new input, cache reads and writes, output. Codex gives it, and names the model in `_meta.quota`. It is priced from the model's list price, because ACP's `cost` is the whole session's so far. A turn cut short has no count: the size of its context stands in as input, which is rough.

Not priced today: a cloud half, which keeps one count of tokens with no model and no split.

Tokens shown are new work: input, output and cache writes. Cache reads are re-sent context: shown apart, as cached, and kept in the cost.

Claude reports a session's usage as a running total, and a resumed session carries on from the total its earlier turns saved. The runner keeps the last total seen for each session (`spent:<session>` in `meta`) and writes only what the turn added (`apps/daemon/src/spend/session.ts`). Rows written before 2026-11-26 counted earlier turns again; each workspace corrects them once when it opens (`spend/correct.ts`).

## Which module

- A keeper's use is its module's.
- Any other run is put against the modules its merged change touched, shared evenly between them.
- The voice and the drawer belong to the module of the page on screen.
- Everything else belongs to none, and shows as "Other".

## The sheet

Opened from the top bar, behind its arrow, and from Usage in search. `GET /api/spend?period=day|week|month`.

One chart at a time. Breakdown shows activity by period and split. Paid to date draws the running total of API-key charges through the current bucket. Subscription usage stays in its separately labelled estimate (E1, E16).

- A choice of Day, Week or Month. Day is today by the hour. Week and Month are the last 7 and 30 days, a bar each, in the owner's own time.
- A choice of Assistants, Modules, Activity or Models. It changes what the colours of the bars stand for.
- One figure, then Paid, Plan at API rates, tokens, cached and voice time.
- Each bar is made of colours for the selected breakdown. A colour means the same thing in every bar: the most costly over the whole period takes the primary chart colour and sits at the bottom, the next four take a tone each, and the rest share one tint.
- Resting on a bar shows what each colour is, what it used and what it cost, for that day or hour. The shared tint shows as "More" in Assistants, Modules and Activity. Models shows each recorded model ID, with Paid, Plan and unpriced usage on each row. Rows with no recorded model show as "Unknown model". A small mark shows use with no cost on the chart (E1). There is no legend and no list (E16, E18).

Labels and numbers only (E16).

## Prices

Read on 2026-11-25 from https://platform.claude.com/docs/en/about-claude/pricing and https://developers.openai.com/api/docs/pricing . Standard tier, short context. They change: re-read the pages before trusting the table. The Decisions API has no line on the pricing page, so a check is priced as its model.
