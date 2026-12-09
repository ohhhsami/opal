# Task board

Every task on one screen, in columns by whoever the next move waits on (the owner, 2026-12-09). The work column at the top right shows what is in flight now; the board shows everything (E11).

## Opening it

- **View all** at the end of the work column, and the board icon in the top bar's tools.
- Full screen over the studio and the column of what waits; toasts stay above. Escape or the cross closes it.

## Columns

Each column is who acts next.

| Column | A task is here when |
|---|---|
| You | It asks the owner a question, waits for a yes or no, waits for the owner's word, or was put down, failed or stopped and is open |
| Opal | Opal works on it, checks that it is done, or will pick it up again at a set time |
| Helpers | A helper works on it, or waits for its computer |
| Done | Done or dropped |

A card shows its name, a state mark (as in the work column; failed is a red cross), what it does now in a few words, the helper's face, and the time of its last move. A card that changes column moves there (View Transitions; none with reduced motion).

## Hidden by default

Failed, dropped and done tasks are hidden. Done today stays. Toggles in the header show failed, dropped and earlier days, with their counts. A failed task belongs to You: it waits for the owner to ask again or drop it.

## Moves

Pressing a card opens its moves beside the columns: what the owner asked, then each move with its time and who made it (the owner, Opal or a helper). Moves: asked, handed to another helper, working, answered, asked again, made a goal, approved, put down, waiting, done, dropped. **Open** goes to the task's work card, while it is still in the work column.

## As built

- `request_moves` table in the daemon's database; `runs/request-moves.ts` records a move at each change of a request and says who a task waits on and whether it failed (the run's status). Requests from before the table get two moves made up from what they hold; a change made where no move is written (a restart, a run cut off) shows at its time.
- `GET /api/board?since=<iso>[&all]`: every open task, and done or dropped ones since then. `requests.board` in `runs/requests.ts`.
- `apps/web/src/views/Board.tsx` and `board.css`; overlay `board` in `state.ts`.
- Not on the board: runs that are no task of the owner's, such as routines.
