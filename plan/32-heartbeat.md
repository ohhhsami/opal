# 32 Heartbeat

What this file is: the glance over the whole egg every 15 minutes, and the nudges it leaves on home. Serves E7, E9, E16. The owner asked for it on 2026-11-30.

## The beat

- Every 15 minutes while the app is open, the scheduler asks for a beat (`apps/daemon/src/hatchlings/heartbeat.ts`).
- One short turn of the agent the hatchlings think with, on its small model (`models.reader`, else Haiku with Claude), at low effort, with no tools, no memory and nothing written. It is billed as a check in the usage ledger ([21-usage.md](21-usage.md)).
- It looks for every hatchling at once, not one turn per hatchling: the notes name each hatchling with its job, module, routines and whether it has a cloud computer.
- What it reads, all from the egg with no tokens spent: records dated near now, records overdue and not done (14 days back), what waits for a yes or no, open offers, cloud approvals, runs that failed today, problems in the definition, empty collections, the growth review, pages never opened, and what it raised in the last day.
- Most beats find nothing. Then nothing shows.

## When there is no beat

- In the first 15 minutes after the daemon starts.
- When the notes are the same as at the last beat: the look costs nothing.
- While the owner is talking: for 3 minutes after their last words.
- While 3 nudges are open.
- When the owner turned it off: Settings, Model keys, Heartbeat (Off or 15 min). On by default.

## Nudges

A nudge is one thing worth the owner's attention. A beat raises at most 3.

| Part | Rule |
|---|---|
| Kind | `do`: something the owner needs to do soon. `improve`: something a hatchling could make better |
| Title | At most 6 words |
| Detail | At most 8 words: what it rests on, with names, dates or numbers |
| Hatchlings | The ones it concerns, by id. The first acts when it is taken. An unknown id is left out; with none left, the first hatchling |
| Button | 1 to 3 words. The task behind it is the hatchling's and is not shown |

- Home shows them as small cards under the greeting's line of time, date and weather, side by side, at most 3. Each card is three rows and no more: the kind's icon and the title, the detail, then the hatchlings' names (which open the first one's conversation), a put-away button and the button that takes it. Each row is one line, cut short when long. Resting the pointer on a card, reaching it with the keyboard or tapping its words opens it to every word; it grows down over the room and the other cards stay as they are.
- They are not in the toasts or the bell, and not in Mission Control: home is where they are read.
- Taking one starts its task with its first hatchling: a run here, or its cloud half for a hatchling with a computer. The others are named in the task.
- An untouched nudge goes after a day. Nothing raised in the last day is raised again, whatever became of it.
- Stored in the egg's `nudges` table. `GET /api/nudges`, `POST /api/nudges/:id` with `take`. The stream sends the whole open list as `nudges`.
