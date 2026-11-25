# 22 The room's life

What this file decides: what the room shows at home, now that the rail is the way around. The hatchlings live there: they play, sleep, work and talk, and the room shows which. Serves E7, E14 and E16 in [00-brief.md](00-brief.md). The room itself is in [15-spatial-shell.md](15-spatial-shell.md).

## What is in the room

- **Hatchlings only.** No module stands in the room: the rail on the left is the navigation ([03-pages-and-views.md](03-pages-and-views.md)). At first launch there is one egg and nothing else. Once the first hatchling has done anything, the furniture is there.
- **No shells.** A newly hatched one is small and stands on its own. Only a hatchling still at the egg stage is an egg, and it lies by the nest.
- **Three areas**, spread to the width of the window, and a table when there is a talk:

| Area | Where | Who is there |
|---|---|---|
| Pen | Front and centre: a mat with a ball and a springy pad | Everyone with nothing else to do |
| Nest | Back left: a round bed | One with nothing ahead of it (no routine with a time, no run). One at a time of the others, when it tires. An egg |
| Board | Back right: a whiteboard on an easel, leaning back to face you squarely | One with a run going. It walks there when the run starts and stays until it ends |
| Table | Outside the pen: behind it, or on the floor in front of the board | Those who talked to each other in the last minute |

## Play

- **A game of the moment.** The pen takes up one game for two to four minutes, then a different one: catch (two or three in a ring, the ball thrown round), tag (one chases, a touch swaps them), football (up to three after the one ball), follow the leader (a line behind one who wanders). About three choices in four are the game of the moment; the rest are a bounce on the pad, another game, or a wander.
- **Alone it still plays.** One hatchling kicks the ball, bounces and wanders.
- **They never share the floor.** Each takes a circle of floor. A walker steers round whoever is ahead of it. Where two would still overlap they are moved apart, and one standing at its place (asleep, at the board, at a table, in a ring) holds it while the other gives way. Pressed against the pen's edge, one slides along it. Tables are walked round, never through. Tested over ten minutes of six at play: never closer than a body.
- **Naps.** Each tires after a minute or two of play and naps for about half a minute. Only one naps of its own accord at a time.
- **Reduced motion.** Everyone stands where they belong and holds still.

## The board

- A to-do list, drawn on the board itself at one texture pixel per screen pixel: work under way first, its box filled, then each routine's next time, soonest first. A box, a name, a time. Six lines; past five, the rest is a number.
- **Pointing at a line** tints it, spells it out beside the board (who, what, when), and its hatchling lights up with its name under it. A click opens that hatchling, or talks to the first.
- A hatchling's name shows only while it is pointed at, on itself or on its line (E16). An egg at first launch keeps its name.

## Talks

- Hatchlings who talked to each other in the last minute, a pair or a group ([17-conversation.md](17-conversation.md)), get a table. They leave what they were doing, the board included, sit round its far side and ends so their faces show, and take turns to speak. The user's talk with one helper is not a table.
- Each talk's table has its own place of the two, its own colour and a round or square top, all following from the talk. Two tables at most. A hatchling in two talks sits at the first.
- A minute after the last word the table goes and they go back to the pen, the nest or the board.

## How it is built

- `packages/shell/src/life/`: the life itself, with no three.js in it. `life.ts` decides who does what, `steer.ts` keeps them apart, `catch.ts` and `ball.ts` are the ball game, `areas.ts` places the areas and tables. It is seeded, so it is tested as it runs.
- The engine steps it each frame at room level and nowhere else. The scene only draws it: `Roamer.tsx` a hatchling, `Furniture.tsx` the mat, nest, board and tables.
- `Room` takes `objects` (with `busy` and `resting`), `board` (the lines) and `meetings` (who talked). The app fills them from `GET /api/room`: runs going, routines' next times, talks with a word in the last minute. It asks again when a run starts or ends, the egg changes, a talk is made, and every 15 seconds while the room is in view.
- The flat path shows the hatchlings as a row and the board as a list.
