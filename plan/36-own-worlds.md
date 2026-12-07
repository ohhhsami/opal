# 36 Worlds of your own

What this file decides: a world a person builds. A bounded 3D space with its own things in it, that others can enter, talk in, share in and play in, and that an assistant can build when asked. Serves E1, E7, E9, E14, E16. Owner asked for it on 2026-11-30. The world everyone shares is in [35-world.md](35-world.md).

## What it is

- **A space with edges**, owned by one account, at an address (`/w/<id>`, 16 random characters, for ever). It has a name, a line about it, a kind and a size, and scenes. One scene is where a visit starts.
- **Kinds and sizes**, in units, wide by long by high (a block is 5 units; a person stands 9 high): a room (40 by 30 by 20, 60 by 40 by 30, 100 by 60 by 40), a field (120 by 120 by 30, 200 by 200 by 40, 320 by 320 by 60), a board (40 by 40 by 10, 60 by 60 by 15, 100 by 100 by 20).
- **Public or private**, as a published thing is ([34-publishing.md](34-publishing.md)). A private world stays off the public list. Anyone with the address can visit by default. The owner can require approval. Public: while at least one signed-in person is in it, it is also found from the world everyone shares and stands there as a small glass dome with the world inside it, at the spot the owner chose, or where its first visitor came from.
- **Who builds**: the owner, and the accounts the owner names. Everyone else visits.
- **The same page as the world**, in another mode: the same figure, the same talk by distance, voice, sharing and games, the same glass panel.

## Private multiplayer

Multiplayer is available in Build and Play. In Share, Invite is a tile across the top of the kinds (Screen, Video, Voice, Game) and opens the same sheet to copy the address. People can open it directly or paste it into Live → Join a world inside Opal (E9, E14, E16).

With **Require approval** on, a visitor signs in and asks to join. The visitor can cancel while waiting. The owner can grant a named account access in advance, sees how many people are waiting and can choose **Play**, **Edit** or **Decline**. Play includes voice, video, screen and game sharing. Edit adds the builder. The owner can change the role or remove access while the person is connected. Named builders already have access. Approved accounts keep their role on the next visit. The worker checks admission before returning the world, its scenes or a live connection.

## What a scene holds

One JSON document per scene. Each save carries the version the builder read. When another builder saves, the page merges independent additions, removals and field edits into the new revision. If two builders change the same field, the first saved value stays and the other builder sees a notice. Receiving a remote revision starts a new undo history so Undo cannot roll back another person’s work.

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
| `settings` | Gravity, the sky (blank follows the shared world’s appearance, day, sunset and night keep the builder’s lighting), the light, the view | |

- A blank sky inherits the home’s appearance. At night a short string of three lanterns marks one edge of a small room or two edges of a larger one. A built screen carries the same subtle edge lighting as a shared artifact. Small, distant curved shapes use fewer faces (E14).
- **A rule** is `when` (a zone entered or left, a key pressed, a time after the scene starts, the scene starting, everyone ready) and `do` (push, move someone, move a platform there and back, change scene, change a colour, show or hide, turn an effect on or off, set words, set a screen's state, start the scene).
- **Everything is clamped, never refused**: a number out of range is brought in, a list too long is cut, an unknown field is dropped. Only an unknown `when` or `do` is an error, said by its place in the list. An assistant is told and fixes it.
- Colours are `#rrggbb`. A material is a colour, one of eight textures (grass, wood, wall, floor, stone, glass, metal, fabric) and how much it glows.

## Building

- **Build and Play.** Whoever may build switches between them. Play is how everyone else is there.
- **Tools**, on keys 1 to 6 and a belt at the bottom: block, shape, player, screen, words, zone. A ghost of what a click will place follows the pointer, snapped to the block grid. Click places. Each tool has a few ready kinds (a grass block, a wall, a ramp, a ball, a wide panel).
- **Change**: click to pick. Q held moves, E sizes, R turns, T removes; 1, 2, 3 pick the axis. Arrow keys nudge. Copy, paste, duplicate. Undo and redo, fifty deep.
- **The inspector** at the right holds only what the picked thing has: colour, texture, glow, solid, words, the screen's page, the rule's when and do. With nothing picked it is not there.
- **Saved as you go**, two seconds after the last change, and on leaving Build.
- **In Build you fly**, as in the world. In Play you are a visitor on foot until you step into a body.

## Its interface

A world someone builds has an interface of its own, in Opal's look ([35-world.md](35-world.md)), not the shared world's.

- **One panel, top left**: a back arrow labelled Everyone above the world's name in both Build and Play (E3, E16); its owner and how many are inside; who you are (or Sign in); Build or Play for whoever may build, with Reset beside it in Play; then, under Play, the buttons that apply now: Enter for every free body by its label, from anywhere in the world, the one you are beside first; in a body, Ready and Leave.
- **In Play** the panel has Nearby and Live, and the dock with Talk and Share sits at the bottom centre ([35-world.md](35-world.md)). Nothing about the world itself is here, and no Ask Opal: those are Build's. There is no Search here. A visitor not signed in is a guest as in the shared world ([35-world.md](35-world.md)): seen under their own name, Nearby and Live, and in the dock Talk with the glad reactions and Chat thread.
- **In Build** the panel is the builder and nothing of the shared world shows, the dock included: the scene (pick, add, rename, start here, remove), then one of Things (what the scene holds, a kind at a time; press one to pick it), Rules (with add), Settings (sky, light, gravity, start when ready) and World. World: the address to copy; for the owner, private or public and who may build (account names); who is inside; for the owner its name and the line about it; its kind and size; Worlds, and for the owner Remove, which asks once.
- **The belt**, bottom centre, is icons with their names and keys: the six tools; move, size, turn and remove, which a press keeps on without the key held; undo and redo. The ready kinds of the tool in hand sit over it. Inside Opal a rail stands at its left with Ask Opal, as the dock's rail does in Play. Like the panel, it moves off the screen while the pointer is not near it, and stays while Ask Opal is open ([35-world.md](35-world.md), Out of the way).
- Code: `world/own/panel.ts`, `world-tab.ts`, `builder.ts`, `belt.ts`, `inspector.ts`, `own.css`.

## Being in it

- **Visitors** walk and fly, talk, share. Pressing a free body's Enter in the panel steps into it, wherever you are: then you run and jump as that body, with the scene's gravity, on blocks and solid shapes. Up to eight bodies a scene.
- **Each page moves its own person** and says where it is. Standing on things, bumping into them and being carried by a platform are worked out on the page that owns the body; the world only passes the result on. Nothing corrects it afterwards.
- **What everyone must agree on is kept by the world** as a small shared state: who is in which body, which scene is running and when it started, what a rule changed (a colour, a word, a screen's state, a thing shown or hidden, a platform set moving and when). A platform's place is arithmetic on the shared clock, so every page draws it the same.
- **A scene starts itself** when the first signed-in person is in it, or, with `startOnReady`, once everyone in a body is ready. Its rules run on every page against the world's clock, so each page writes the same change and it is kept once.
- **Gravity is per block**, and a jump is a block and a quarter high, about a second in the air. Walking off an edge falls and lands; nothing snaps a body to the floor from a height.
- **A new world is private**, opens in Build for whoever may build it, and has a floor to its edges and one body in the middle. An account keeps up to 50 worlds; a world holds up to 100 people, with the shared world's limits on guests and pace ([35-world.md](35-world.md)).
- **Not built**: loose things that several people push about (they need one page to referee), sounds, loaded 3D models, a written script language beyond rules, and picking several things at once.

## Made by an assistant

The workspace coding agent builds worlds by default. Settings → Connections → World builder can route world edits through the bundled Codex adapter to a tool-capable Responses API on this Mac. The owner supplies its loopback base URL and model ID. Each model keeps its own world conversation session. An unavailable local model reports failure in the world (E9, E15).

- **The `world` tool**: lists the owner's worlds, makes one, reads a scene, writes a scene, changes the name and who sees it. A written scene comes back as the world kept it, with what was wrong, so the assistant fixes and writes again.
- **It reads before it writes.** A write carries the version the run last read, and a scene that exists is never written unread: what the owner built by hand is not written over. The scene is also a file in the run's folder, one thing to a line, and is written from there. A second world of the same name is not made.
- **The build-a-world skill** says how a scene is written, what makes a space good to be in, how to lay out floors, walls and light, how to write a screen's page and rules.
- **A screen's page, a rule, a whole scene, a world from nothing** are all the same thing to an assistant: the scene document, edited.
- **A picture on a wall** is the `picture` tool's picture, put into a screen's page. The assistant writes `picture:<id>`; the tool puts the picture into the page itself, made smaller until the page fits, and shows it as a short name when the scene is read back.
- **Edit this world.** **Ask Opal** is in Build only, at the bottom: an icon on a rail at the belt's left. It opens the AI window over the belt, in the middle, with the conversation, progress and edit field; pressed again it folds away. The window can be dragged, and the owner can pop it out beside Opal. Closing it, or going to Play, keeps the edit running: a dot on the button, and the line of what Opal is doing as its name. The manual builder and the 3D scene stay available. It appears for people who can build when they open the world inside Opal. Opal applies it anywhere in the existing world, across scenes when needed. The same box works with any object selected or with nothing selected. Opal receives the world ID and the scene the owner is viewing so it can understand “here”. Follow-ups stay in the world's own [conversation](17-conversation.md). The request and reply stay with the field. The activity panel appears in the AI window on Send. It shows elapsed time, the current action and the last five tools used. A scene read back after a save shows its name and version. The panel follows the specific world’s run from queue through completion, waiting or failure, including when the owner changes modes (E9, E16). A send error appears there and the owner can edit and retry. The scene updates as Opal writes it (E9, E16).
- **A game** is still a published thing ([35-world.md](35-world.md)).

## Where it is reached

- Worlds, a list in the panel at the top left and never a pop-up (owner, 2026-12-06): a tab of the shared world's panel, and in a built world a page of its panel opened from World in the builder, in place of what the panel held, with a way back: a field to search with New beside it, and under it the owner's own worlds. Typing narrows them and finds by name those that are live and public. New is a pop-up of its own: a name, a kind, a size.
- In Opal: Everyone's window shows a world of your own in place of the shared one, and back. The page there holds only a visiting session, so what it makes and builds it asks of Opal (`egg:call`), which sends it on as the owner: calls about worlds and nothing else.
- A dome in the shared world: clicking it shows its name, the line about it, whose it is, its kind and size, how many are inside, and Enter. Search's Worlds lists every live one and flies to its dome ([35-world.md](35-world.md)).

## Seen from the shared world

- **The dome is as large as the world is wide**, 9 to 15 across its radius. Within 150 of it the world itself is inside the glass: the running scene’s blocks (the start scene before Play begins) nearest the middle (120 at most) as small boxes in their colours, its largest shapes with their rotation and live platform movement (24), its screens as bright panels (16), and a dot for each signed-in person where they are. Further off: the glass, the disc and the name. Past 420: the disc and the name.
- **The world says what is inside it.** With each beat (20 s, and at once when someone comes, leaves, the running scene changes or the visible scene is written) it tells the shared world how many are in, and its miniature when that changed. The shared world keeps the miniature beside the world's place and hands it to a page once: a page names the miniatures it holds.
- **Dots are asked for, not sent.** A page near a dome asks every second (every five otherwise). For the six live worlds nearest that viewer the shared world asks each world where its people are, at most once a second for each, however many are looking.
- **Place in Everyone**, an icon of that name beside each of the owner's worlds in Everyone → Worlds, makes that world public, places its live dome at the nearest free spot and enters it. The requested spot is kept for later visits. Making the world private removes the placement. **Going in carries where the person stood**; a world with no chosen spot comes alive there, 40 clear of any other dome. **Going out carries where the dome stands**, and the shared world puts the person down beside it, the dome in view. A private world has no dome: leaving it arrives as anyone arrives.
- **Sharing inside a built world** works like Everyone. A screen or camera appears above the host and opens in a large viewer on click. Share → Game has the same games, including those made with Opal, and its All games opens them in the panel ([35-world.md](35-world.md)). Sharing puts the game picture above its host. Opening it seats the visitor at that share’s table. Its player count returns to this world (E9, E11, E16).

## As built

- Contract: `packages/schema/src/own-world.ts`. Worker: `apps/cloud/src/own/` (one object per world, `OwnWorld`). Page: `apps/cloud/world/own/`. Daemon: `apps/daemon/src/world/` and the skill `build-a-world`.
- What is and is not proven: the last row of [12-build-phases.md](12-build-phases.md).
