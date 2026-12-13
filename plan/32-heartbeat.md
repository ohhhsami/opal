# 32 Heartbeat

What this file is: the glance over the whole workspace every 15 minutes, and the nudges it leaves among what waits for the owner. Serves E7, E9, E16. The owner asked for it on 2026-11-30.

## The beat

- The scheduler also checks for interrupted requests on startup and every 30 seconds. This reads the workspace database and works even with heartbeat nudges off ([26-several-at-once.md](26-several-at-once.md), E9).
- Every 15 minutes while the app is open, the scheduler asks for a beat (`apps/daemon/src/hatchlings/heartbeat.ts`).
- One short turn of the agent the assistants think with, on its small model (`models.reader`, else Haiku with Claude), at low effort, with no tools, no memory and nothing written. It is billed as a check in the usage ledger ([21-usage.md](21-usage.md)).
- It looks for every assistant at once, not one turn per assistant: the notes name each assistant with its job, module, routines and whether it has a cloud computer.
- What it reads, all from the workspace with no tokens spent: records dated near now, records overdue and not done (14 days back), what waits for a yes or no, open offers, cloud approvals, runs that failed today and still stand (one is left out once a later run of the same assistant worked: the limit lifted, the sign-in came back), problems in the definition, empty collections, the growth review, pages never opened, and what it raised in the last day.
- Most beats find nothing. Then nothing shows.

## Connected apps and priorities

The owner chooses which signed-in apps Heartbeat can read in **Settings → Helpers → Work → Heartbeat apps**. Each workspace keeps its own selection. Each permission belongs to that connection and account. Removing it clears its open nudges. A background check can surface a Gmail message, a Google Calendar event, a GitHub notification or an assigned Linear issue. It uses a fixed read operation and a limited set of recent or upcoming items (E7, E9).

Each supported reader checks up to eight items. The daemon ranks their metadata using signs of urgency and the workspace’s priorities. Provider text stays out of the heartbeat model prompt. Priority labels help the reader rank workspace facts and help Opal choose among relevant setup offers. At most one app nudge takes a place on each beat. The same source link is skipped for a day. An app nudge opens its source from the toast or bell. Its button gives the owner the next step directly (E1, E16).

**Settings → General → Priorities** holds up to eight priorities. Owner-entered topics come first. With learning on, work topics mentioned in requests on two or more different days can fill the remaining places. Evidence comes from the latest 80 eligible owner messages within 30 days. The owner can see the day count, correct a topic or remove it. Switching learning off leaves their own priorities in place. Switching it back on starts a fresh evidence window.

For the steps and an example, see the [Heartbeat guide](heartbeat-guide.md). The catalog readers use [GitHub notifications](https://github.com/github/github-mcp-server/blob/main/pkg/github/notifications.go) and [Linear’s MCP server](https://linear.app/docs/mcp).

## When there is no beat

- In the first 15 minutes after the daemon starts.
- When the workspace notes are unchanged, Opal skips the model turn. Selected apps are still checked for fresh items.
- While the owner is talking: for 3 minutes after their last words.
- While 3 nudges are open.
- When the owner turned it off: Settings, Helpers, Work, Heartbeat (Off or 15 min). On by default.

## Nudges

A nudge is one thing worth the owner's attention. A beat raises at most 3. App nudges use the source item’s own detail and a fixed button that opens its validated provider link. The workspace reader uses these rules for its nudges.

| Part | Rule |
|---|---|
| Kind | `do`: something the owner needs to do soon. `improve`: something an assistant could make better |
| Title | At most 6 words |
| Detail | One complete sentence of up to 20 words. Give the most relevant fact and say what happened (E16) |
| Assistants | The ones it concerns, by id. The first acts when it is taken. An unknown id is left out; with none left, Opal |
| Button | 1 to 3 words, and whose step it is. An assistant's: a verb first, shown after its name (Coshani review launch items), and its task is not shown. The owner's own: their step (Answer, Open launch items) |
| Opens | Only when the step is the owner's: a waiting proposal, an open offer (by its askId), a cloud approval, or a page, by the id in the notes. One naming nothing that still waits is not raised |
| Runs | The failed runs it rests on, by id, if any. Not shown. One that reads as a failure and names none is tied to the standing failures of its assistants |

- They show with everything else that waits for a yes or no: a toast that stays, on the right under the top bar, wherever the owner is, and in the bell ([17-conversation.md](17-conversation.md)). The owner asked for this on 2026-12-03: the cards they had under the greeting were in the way.
- The toast carries the assistants' names (which open the first one's conversation), the title, the detail, Not now, and the button that takes it. They come last in the list, after approvals, messages, proposals and choices.
- Opened, it has a reply box. Taken with words, they go to the assistant at the end of its task.
- The owner asked on 2026-12-07 that a button for their own step give them the means to take it, never a message to an assistant: a nudge said Answer now, did nothing they could see, and a reminder they needed must still come. So a nudge that opens a proposal, an offer or a cloud approval is that thing, with its own answers (Accept and Decline, the options, Once and Deny), under the nudge's title, in the place of its own toast, even one put away. Answered, the nudge goes with it. One that opens a page has Not now and its button, which opens the page. Neither starts a run.
- Not now puts it away for good. The cross puts the toast away and leaves it in the bell.
- They are not in Mission Control.
- Taking an assistant's one starts its task with the first it names: a run here, or its cloud half for an assistant with a computer. The others are named in the task.
- An untouched nudge goes after a day. Nothing raised in the last day is raised again, whatever became of it, nor a failure already raised under other words.
- One about failed runs goes by itself once none of them stands. The owner asked for this on 2026-12-04: a card kept saying a usage limit that had lifted a minute after.
- An assistant sees the open nudges that name it (Opal: all) with its `nudges` tool and puts one away when it is done or no longer true.
- Stored in the workspace's `nudges` table. `GET /api/nudges`, `POST /api/nudges/:id` with `take`. The stream sends the whole open list as `nudges`.
