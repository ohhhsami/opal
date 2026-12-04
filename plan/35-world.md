# 35 The world

What this file decides: the public area as a place. Everyone is one white 3D world, in a window, where published things stand with their pictures and people fly between them, talk to whoever is near, share what they are doing and play together. Serves E1, E11, E14, E16. Owner asked for it on 2026-11-30. Worlds a person builds are in [36-own-worlds.md](36-own-worlds.md).

## Where it runs

- **The world is a page of the network** (`/world`), like the frame round a published thing ([34-publishing.md](34-publishing.md)). One page for a visitor on the web and for the owner inside Opal.
- **In Opal it is a window.** Everyone is that page in one window. It opens on a sideways flick from an empty workspace and sits above the Published gallery ([34-publishing.md](34-publishing.md)). Opal hands it the owner's visiting session after the `#`. Opening a thing, signing in and asking an assistant for something go back to Opal by message.
- **Drawn with the room's renderer** (three.js `WebGPURenderer`, held to its WebGL 2 backend: the owner asked for WebGL), with the room's own creatures, materials, shapes, motes and life, taken from `packages/shell` through one file (`world/egg.ts`) that brings no React. No model is loaded: the creatures are sculpted on the page, all ten before the loader lifts.
- **One object keeps it** (`World`, named `public`): where everything stands, how often each thing was opened, and the room everyone is in.

## What stands in it

| Thing | Is | Stands |
|---|---|---|
| Pillar | A group of topics that are often on the same thing | In rings round the middle: one, then 8, 12, 16. The group with most topics in the middle |
| Topic | One or two words a thing is about | In orbit round its pillar, eight to a ring, the busiest highest |
| Thing | A published website or document, public | In a spiral round each of its topics. Its first topic is where a search takes you |

- **Topics come from the thing.** The assistant that builds a site names up to four in `egg.site.json` (`topics`). With none, a thing stands under `writing` (a document), `together` or `websites`.
- **Its picture.** When a thing is published, Chrome on the owner's computer opens it and takes a picture (1280 by 800, kept at half size as a JPEG), which goes up beside its files. The world draws the picture on the thing's card, in the inspector and in search. A thing with no picture yet shows its title on colour.
- **Where things stand is arithmetic** on ids and counts: the same things always stand in the same places. Two topics are one pillar when they share at least two things, a fifth of their things, and more than chance would give.
- **Order round a topic**: opens times four, plus up to six points for being less than three days old. The first three are large, ten are shown, the rest are found by searching.
- **Laid out again** three seconds after anything is published, changed or taken down, and at most once a minute for opens. A page asks what changed every ten seconds.
- **Sent by cell.** The world is cut into cells 64 wide. A page is sent the 13 by 13 cells round the person (11 by 11 on a narrow screen), and asks again when they come within two cells of the edge.

## How it looks

White first, colour as accent. This is the room's own register ([15-spatial-shell.md](15-spatial-shell.md)) at the size of a city: sculpted felt, pearl and lacquer, soft coloured shadows. No grey, no hairlines, and no outlines but the line round every body ([38-figure-look.md](38-figure-look.md)).

- **A light field all round**, drawn on one ball round the view: pools of pastel that wander in the sky, still pools on the floor, both white at the horizon. Fog to `#fbfaff` from 180 to 1728.
- **One soft key light** from above and in front, a rose light opposite it that throws no shadow (a world is seen from every side), a fill that is rose from below, and the room's reflections.
- **Shadows are colour.** The floor draws only where a shadow falls, running from a warm hue to a cool one; a sheet of the same stuff lies over every mat. The shadow map follows the person and widens as they climb. Its edge is softened by sixteen looks at the map (the renderer's own soft shadows cannot tell a creature from the ground over a city's depth).
- **Colour is the room's lacquer palette** (the eight tile colours), picked by an id's hash.
- **A pillar** is a pearl tower with three lacquer bands, beads climbing round it and its name on a pill above. It stands on a **plaza**: a long rounded mat in its colour, lying along the line out from the middle of the world so neighbours never touch, with a play mat at each end.
- **A topic** is a lacquer tile, like a module's in the room, turned to whoever looks, its `#name` on a pill under it. A string of pearls hangs from the pillar's top to each of its topics.
- **Scenery**: great pearl workspaces in felt nests, stacks of lacquer pebbles, felt arches, low pale hills, laid out by arithmetic; white clouds that drift over and throw shadows; the room's motes in the palette's colours, in a box that goes with the view.
- **Things are hidden until asked for.** At rest the world is pillars and topics. Opening a topic fans its things out as a wall of cards, each on a string of lacquer beads, each dropping into place. One topic is open at a time. A card is a white slab with round corners that faces whoever looks: the thing's picture over its title, a soft shadow in its colour behind.
- Far things go to white in the fog; labels and cards fade by the same distances.
- The interface over the scene is Opal's own ([04-ui-library.md](04-ui-library.md), E16): its tokens copied into the page's sheet (the page is served on its own), white glass with 24 px corners, a hairline and a shadow in the accent's hue, Geist for words and Instrument Serif for a name, pill buttons, a segmented track for one choice of a few. Every button that is only an icon has a name, shown when rested on (`world/tips.ts`). The shared pieces are listed at the top of `world/world.css`.
- **No emoji.** Reactions and the assistants' bubbles are drawn icons.

## The person

- **Any creature of Opal's list or one of your own** ([37-creatures.md](37-creatures.md)), fully grown, about 10 tall: the one chosen in the panel (kept on this computer, sent as `look`), else the figure the person's name gives. A person who has chosen nobody is a figure, drawn with a line ([38-figure-look.md](38-figure-look.md)), never one of the ten: the ten are Opal's own, for whoever picks one. Whoever they are, the body has the line. The picker and the chip show the room's sculpted portraits.
- **It flies.** Standing still it hangs on quick wingbeats. Moving, it turns to where it is going, lies forward, banks into turns and noses up or down as it climbs or sinks, and leaves a pearl bead every 3.2 units. Low and still, it lands and stands.
- Keys: W A S D or arrows, E up, Q down. 48 a second across, 34 up and down, nothing to bump into, 0 to 360 high. Holding Shift builds from one to five times the speed over ten seconds.
- The view follows from behind: drag to look round, wheel for distance (20 to 150). It circles a point over the person's head, so they sit low in the picture. Past a third of a radian of tilt, forward follows the view, so looking up and pressing W climbs.
- Others are drawn the same way, with their name on a pill. They are sent five times a second while moving and once at rest, and eased to where they were last said to be.

## Getting about

- **Search** is the public list's search ([34-publishing.md](34-publishing.md)), twelve at a time. Choosing a result draws the way for 850 ms, carries the person along a raised arc (2.6 to 7.2 s), opens the topic and pushes in to read the card.
- **Search has a second way to look: Worlds.** It lists the worlds people have built that are public and have someone in them, all of them when nothing is typed, each with whose it is, its kind and how many are inside. Choosing one flies the person to its dome and opens its card ([36-own-worlds.md](36-own-worlds.md)).
- **Reading a thing**: the view goes most of the way to first person, other cards dim, the rest of the screen frosts a little. The inspector shows its picture, title, what it is about, whose it is and Open.
- **Open** shows the thing itself: inside Opal as any published thing opens there, on the web in the world's own window over the scene. It counts as an open.
- Clicking a topic opens it. Escape, or moving, lets go.

## Who else is there

- **Assistants live on the plazas.** Each end of a plaza is a yard run by the room's own life ([22-room-life.md](22-room-life.md)): up to ten of mixed kinds and ages (two in three a figure, the rest the ten and the Monsters) play the pen's game of the moment (catch, tag, football, follow the leader), bounce on the pad, sleep on bean bags, sit round a table and talk in turns with drawn bubbles; the winged ones fly over it. Who talks and who sleeps changes every minute or so. The eight yards nearest what the person looks at are filled (10, 8, 6, 5, 4, 4, 3, 3), whatever the size of the world.
- **Others are on the wing round the topics**: one alone and thinking, two talking, a group, some chasing each other round a topic. Five in six are figures and one is one of the ten or a Monster, and no two of a party are the same (owner, 2026-12-02: the odd figures are most of who is about; a world of the ten alone was too sweet). They fly in, hang there, show a bubble, move on, leave. Each page makes its own; none are sent. A world with no topic yet is not left empty: five parties gather in the air round where a person arrives.
- **A new thing is carried in.** For ten minutes after a thing is published, one of them flies to where it stands with a lacquer parcel and says its title.
- **A guest is seen too** (owner, 2026-12-02: the world is a site, so people come without an account). A visitor not signed in flies, searches, reads, hears voices and sees shares near them, and is shown to others under a name of their own. On arrival a small card asks for it, with Sign in beside; leaving it blank or closing the card keeps a name made by chance (two words, like `Quiet Otter`). The name is kept in the browser (`egg-world-guest-name`) and changed from the choice of creature, which for a guest is Opal's list only. A guest's name pill has no dot: the dot is an account's. A guest has no words and no sharing: Talk shows only the nine glad reactions (`GUEST_REACTIONS`), and the room refuses anything else from them. Inside Opal the card is not shown: there Opal signs in.
- **Arriving**, everyone looks at the pillar that matters most, each from a spot a little to one side, so two people do not stand in one another.
- **One window each.** The same person in a second window takes the place of the first; the first says so and comes back when it is looked at again.

## Talking and sharing

All of it is by distance. Numbers are in `WORLD_TALK` in `packages/schema/src/world.ts`.

- **Talk** is a bubble over your head for eight seconds, up to 160 characters. Nothing is kept. The nearest 20 within 180 read it; everyone further sees only that you spoke. A new bubble sends the old one drifting up. `/` goes to the field, Enter sends and gives the keys back to flying.
- **Reactions** are twelve drawn icons sent the same way, as often as five a second. Words: two a second, forty a minute. A guest has nine: none of sad, angry or eyes.
- **Voice** is a microphone that walks with you: on or off. Loudness is distance on the ground: full within 7.7, then falling steeply to nothing at 96.
- **Share nearby**: your screen, your camera, your voice, or a game. It floats above your head, facing whoever looks. Everyone sees that it is there; the nearest 20 within 96 get the picture and sound. Sharing roots you to the spot and draws the circle on the ground.
- **Inside someone's circle you ask to join.** They say yes, and yours becomes part of theirs: unlisted, heard from their spot, ended when you walk out or they stop. They can put you out.
- **Live** lists every share that is rooted, whole world. Choosing one flies you to 18 from its host, facing it.
- **A game is a published thing people are in together** ([34-publishing.md](34-publishing.md)): a site with `together` on. Sharing one puts its picture above your head with its title and how many are at its table; whoever is near opens it and is in it with you. Live lists it with that count. Nothing here takes a model key.
- **Each share is a table of its own.** The thing's room is opened under the share's id (`/s/<thing>#room=<share id>`, `?room=` on its socket): its own shared state, starting empty, and its own count of people. Two shares of one game are two games. At a table whoever is signed in plays, whatever the thing's own setting for who edits; a guest watches. A thing keeps at most 400 tables, and one nobody has opened for a day is cleared. The thing's own room, opened without a table, is untouched.
- **The game library**, a sheet opened from the foot of the panel and from Share's Game mode: the person's own games, each with its picture, title, what it is about and Share. With none it shows three fanned cards and one way on: inside Opal, New game; on the web, one line with Opal's mark saying where games are made.
- **A new game is a conversation with Opal, made apart** ([17-conversation.md](17-conversation.md)), inside Opal only: never in its thread, never handed to a helper. The person says what they want; the page hands Opal their words and a brief (2 or more people in a browser, everything in `egg.room.state`, seats, published for everyone under `games`, say when it is online); Opal passes back that the assistant is at work, on what, and what it says. The person may reply in the same thread. The page watches the person's games while it waits: the one that appears, or changes, is shown in the thread, chosen in the library and ready to share. One thread at a time, kept for the visit.
- **Not built for games**: copying someone else's game to make your own from it, seats and a lobby kept by the world (a game keeps its own seats in its state), and a moving picture of the game above its host (the picture is the one taken when it was published).
- **Sound and picture go straight between people** (WebRTC, the object only introduces them). No media service to rent or key to hold. Each share reaches at most 20.

## What the owner sees first

One window. The world behind a ring of light while it loads, then: a panel at the top left, nothing else. The panel: Everyone and how many are here; who you are, as your creature's face and your name, which opens the centred body picker ([37-creatures.md](37-creatures.md)); Talk, Share, Live, Search; and at its foot the way to Worlds. The body you choose is kept in the browser as `egg-world-look` and told to the other parts as `look`. A guest sees their name and one Sign in, and only Talk (the glad reactions), Live and Search. No heading, no instructions (E16). At 720 px and below the panel spans the width and folds to its tabs, and the other sheets rise from the bottom.

Inside Opal the top right belongs to what is waiting for the owner (cards about 320 px wide and up to 420 px tall), so there the inspector sits at the bottom right, small. Opal's talk line is hidden while the world shows. With a mouse, Opal's header also starts tucked away and the world takes the top gutter. Resting on the top edge or focusing a header control brings it back over the world (E14, E16). The header stays visible on devices without hover.

## Kept from sliding

- Motes and clouds fill boxes that follow the view, so a large world is not empty of them.
- A place asked for ahead (a search result being flown to) stays loaded beside the person's own until they arrive.
- A share's screen is clicked to look at it; the bar that picks between one host's several screens is not built.
- A walking voice inside someone's circle joins by asking, like any other share; nothing offers it.

## As built

- Contract: `packages/schema/src/world.ts`. Worker: `apps/cloud/src/world/`. Page: `apps/cloud/world/`, bundled into `public/_egg` with the frame. App: `apps/web/src/views/published/World.tsx`.
- What is and is not proven: the last row of [12-build-phases.md](12-build-phases.md).
