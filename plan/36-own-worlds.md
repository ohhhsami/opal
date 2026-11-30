# 36 Worlds of your own

What this file decides: a world a person builds. A bounded 3D space with its own things in it, that others can enter, talk in, share in and play in, and that a hatchling can build when asked. Serves E1, E7, E9, E14, E16. Owner asked for it on 2026-11-30. The world everyone shares is in [35-world.md](35-world.md).

## What it is

- **A space with edges**, owned by one account, at an address (`/w/<id>`, 16 random characters, for ever). It has a name, a line about it, a kind and a size, and scenes. One scene is where a visit starts.
- **Kinds and sizes**, in units, wide by long by high (a block is 5 units; a person stands 9 high): a room (40 by 30 by 20, 60 by 40 by 30, 100 by 60 by 40), a field (120 by 120 by 30, 200 by 200 by 40, 320 by 320 by 60), a board (40 by 40 by 10, 60 by 60 by 15, 100 by 100 by 20).
- **Public or private**, as a published thing is ([34-publishing.md](34-publishing.md)). Private: whoever has the address enters. Public: while someone is in it, it is also found from the world everyone shares and stands there as a small glass dome with the world inside it, where its first visitor came from.
- **Who builds**: the owner, and the accounts the owner names. Everyone else visits.
- **The same page as the world**, in another mode: the same figure, the same talk by distance, voice, sharing and games, the same glass panel.

## What a scene holds

One JSON document. It is saved whole; the last save wins; a save from an older version is refused so nothing is lost silently. Everyone inside is told and reads it again.

| In it | Is | Most |
|---|---|---|
| `blocks` | A solid box on the grid: a floor, a wall, a step | 4096 |
| `shapes` | A box, ball, capsule, cylinder, cone, plane or panel, anywhere, any turn. Solid or not. May carry whoever stands on it | 512 |
| `screens` | A flat surface showing a page of HTML and CSS, no script, with `{{state.x}}` places filled from its state | 64 |
| `texts` | Words standing in the air | 256 |
| `spawns` | A body to step into: where a player starts, how it looks, whether it jumps, how its view follows | 8 |
| `zones` | An unseen box that notices who walks in and out | 128 |
| `effects` | Sparkles or a trail on a thing | 256 |
| `rules` | When something happens, do something | 256 |
| `settings` | Gravity, the sky (blank, day, sunset, night), the light, the view | |

- **A rule** is `when` (a zone entered or left, a key pressed, a time after the scene starts, the scene starting, everyone ready) and `do` (push, move someone, move a platform there and back, change scene, change a colour, show or hide, turn an effect on or off, set words, set a screen's state, start the scene).
- **Everything is clamped, never refused**: a number out of range is brought in, a list too long is cut, an unknown field is dropped. Only an unknown `when` or `do` is an error, said by its place in the list. A hatchling is told and fixes it.
- Colours are `#rrggbb`. A material is a colour, one of eight textures (grass, wood, wall, floor, stone, glass, metal, fabric) and how much it glows.

## Building

- **Build and Play.** Whoever may build switches between them. Play is how everyone else is there.
- **Tools**, on keys 1 to 6 and a belt at the bottom: block, shape, player, screen, words, zone. A ghost of what a click will place follows the pointer, snapped to the block grid. Click places. Each tool has a few ready kinds (a grass block, a wall, a ramp, a ball, a wide panel).
- **Change**: click to pick. Q held moves, E sizes, R turns, T removes; 1, 2, 3 pick the axis. Arrow keys nudge. Copy, paste, duplicate. Undo and redo, fifty deep.
- **The inspector** at the right holds only what the picked thing has: colour, texture, glow, solid, words, the screen's page, the rule's when and do.
- **Saved as you go**, two seconds after the last change, and on leaving Build.
- **In Build you fly**, as in the world. In Play you are a visitor on foot until you step into a body.

## Being in it

- **Visitors** walk and fly, talk, share. Walking into a free body and pressing its button steps into it: then you run and jump as that body, with the scene's gravity, on blocks and solid shapes. Up to eight bodies a scene.
- **Each page moves its own person** and says where it is. Standing on things, bumping into them and being carried by a platform are worked out on the page that owns the body; the world only passes the result on. Nothing corrects it afterwards.
- **What everyone must agree on is kept by the world** as a small shared state: who is in which body, which scene is running and when it started, what a rule changed (a colour, a word, a screen's state, a thing shown or hidden, a platform set moving and when). A platform's place is arithmetic on the shared clock, so every page draws it the same.
- **A scene starts itself** when the first signed-in person is in it, or, with `startOnReady`, once everyone in a body is ready. Its rules run on every page against the world's clock, so each page writes the same change and it is kept once.
- **Gravity is per block**, and a jump is a block and a quarter high, about a second in the air. Walking off an edge falls and lands; nothing snaps a body to the floor from a height.
- **A new world is private**, opens in Build for whoever may build it, and has a floor to its edges and one body in the middle. An account keeps up to 50 worlds; a world holds up to 100 people.
- **Not built**: loose things that several people push about (they need one page to referee), sounds, loaded 3D models, a written script language beyond rules, picking several things at once, and naming who else may build from the page (the network takes the names; nothing asks for them yet).

## Made by a hatchling

Nothing here takes a model key. What a model makes for a world, a hatchling makes, with the owner's own agent ([05-agent-runtime.md](05-agent-runtime.md)).

- **The `world` tool**: lists the owner's worlds, makes one, reads a scene, writes a scene, changes the name and who sees it. A written scene comes back as the world kept it, with what was wrong, so the hatchling fixes and writes again.
- **It reads before it writes.** A write carries the version the run last read, and a scene that exists is never written unread: what the owner built by hand is not written over. The scene is also a file in the run's folder, one thing to a line, and is written from there. A second world of the same name is not made.
- **The build-a-world skill** says how a scene is written, what makes a space good to be in, how to lay out floors, walls and light, how to write a screen's page and rules.
- **A screen's page, a rule, a whole scene, a world from nothing** are all the same thing to a hatchling: the scene document, edited.
- **A picture on a wall** is the `picture` tool's picture, put into a screen's page. The hatchling writes `picture:<id>`; the tool puts the picture into the page itself, made smaller until the page fits, and shows it as a short name when the scene is read back.
- **Asked from inside the world**: in Build, inside Egg, one field (Ask) sends what the owner typed to the first hatchling with which world and scene it is about and what is picked. The scene changes in front of them as the hatchling writes it.
- **A game** is still a published thing ([35-world.md](35-world.md)).

## Where it is reached

- In the world's panel: Worlds. The owner's own, a field to find one by name among those that are live and public, and New (a name, a kind, a size).
- In Egg: Everyone's window shows a world of your own in place of the shared one, and back. The page there holds only a visiting session, so what it makes and builds it asks of Egg (`egg:call`), which sends it on as the owner: calls about worlds and nothing else.
- A dome in the shared world: clicking it shows what it is and Enter.

## As built

- Contract: `packages/schema/src/own-world.ts`. Worker: `apps/cloud/src/own/` (one object per world, `OwnWorld`). Page: `apps/cloud/world/own/`. Daemon: `apps/daemon/src/world/` and the skill `build-a-world`.
- What is and is not proven: the last row of [12-build-phases.md](12-build-phases.md).
