# 35 The world

What this file decides: the public area as a place. Everyone is one white 3D world, in a window, where published things stand with their pictures and people fly between them, talk to whoever is near, share what they are doing and play together. Serves E1, E11, E14, E16. Owner asked for it on 2026-11-30. Worlds a person builds are in [36-own-worlds.md](36-own-worlds.md).

## Where it runs

- **The world is a page of the network** (`/world`), like the frame round a published thing ([34-publishing.md](34-publishing.md)). One page for a visitor on the web and for the owner inside Egg.
- **In Egg it is a window.** Everyone, down from Published, is that page in one window. Egg hands it the owner's visiting session after the `#`. Opening a thing, signing in and asking a hatchling for something go back to Egg by message.
- **Drawn with WebGL** (three.js `WebGLRenderer`), from shapes and textures drawn on a 2D canvas. No model is loaded, nothing casts a shadow, nothing is post-processed.
- **One object keeps it** (`World`, named `public`): where everything stands, how often each thing was opened, and the room everyone is in.

## What stands in it

| Thing | Is | Stands |
|---|---|---|
| Pillar | A group of topics that are often on the same thing | In rings round the middle: one, then 8, 12, 16. The group with most topics in the middle |
| Topic | One or two words a thing is about | In orbit round its pillar, eight to a ring, the busiest highest |
| Thing | A published website or document, public | In a spiral round each of its topics. Its first topic is where a search takes you |

- **Topics come from the thing.** The hatchling that builds a site names up to four in `egg.site.json` (`topics`). With none, a thing stands under `writing` (a document), `together` or `websites`.
- **Its picture.** When a thing is published, Chrome on the owner's computer opens it and takes a picture (1280 by 800, kept at half size as a JPEG), which goes up beside its files. The world draws the picture on the thing's card, in the inspector and in search. A thing with no picture yet shows its title on colour.
- **Where things stand is arithmetic** on ids and counts: the same things always stand in the same places. Two topics are one pillar when they share at least two things, a fifth of their things, and more than chance would give.
- **Order round a topic**: opens times four, plus up to six points for being less than three days old. The first three are large, ten are shown, the rest are found by searching.
- **Laid out again** three seconds after anything is published, changed or taken down, and at most once a minute for opens. A page asks what changed every ten seconds.
- **Sent by cell.** The world is cut into cells 64 wide. A page is sent the 13 by 13 cells round the person (11 by 11 on a narrow screen), and asks again when they come within two cells of the edge.

## How it looks

White on white, colour as accent. This is the room's own register ([15-spatial-shell.md](15-spatial-shell.md)) at the size of a city.

- Background `#fbfcff`, floor white, fog `#f4fbff` from 180 to 1728: no horizon line. A faint ring of city outline stays on the horizon and follows the person.
- Bodies are white and see-through, unlit. Colour is outlines, hoops, labels and paper confetti, in six accents (`#ff4fa8 #2dd8ff #ffd84d #7ce85b #ff9548 #7ed7ff`) picked by an id's hash. No grey.
- Everything floats and breathes: hoops bob, rings turn, towers drift, 2,200 pieces of confetti hang in the air and never fall.
- A pillar is a see-through cylinder with three hoops and its name above. A topic is a small ringed ball with a `#label`. A pale line joins each pillar's top to its topics.
- **Things are hidden until asked for.** At rest the world is pillars and topics. Opening a topic fans its things out as a wall of cards on glowing curved branches, each dropping into place. One topic is open at a time. A card is the thing's picture over its title.
- Far things fade, they do not pop: every object's opacity follows the fog distances.
- Type is Geist. Panels are glass: white at nine tenths over a blur, hairline lines, 8 px corners.
- **No emoji.** Reactions and the bubbles of the people who are not real are drawn icons.

## The person

- **A human figure**, from the same shapes as the rest: head, body, two arms, two legs, white with an outline in the person's colour, a hoop turning at the waist and a small light above the head. About 12 tall.
- **It flies.** No walk. Standing still it hangs and bobs. Moving, it turns to where it is going and leans into it, flat out at full speed with arms back and legs trailing, and leaves a puff every 2.2 units.
- Keys: W A S D or arrows, E up, Q down. 48 a second across, 34 up and down, nothing to bump into, 12 to 360 high. Holding Shift builds from one to five times the speed over ten seconds.
- The view follows from behind: drag to look round, wheel for distance (16 to 110). Past a third of a radian of tilt, forward follows the view, so looking up and pressing W climbs.
- Others are the same figure, smaller, with a `#name`. They are sent five times a second while moving and once at rest, and eased to where they were last said to be.

## Getting about

- **Search** is the public list's search ([34-publishing.md](34-publishing.md)), twelve at a time. Choosing a result draws the way for 850 ms, carries the person along a raised arc (2.6 to 7.2 s), opens the topic and pushes in to read the card.
- **Reading a thing**: the view goes most of the way to first person, other cards dim, the rest of the screen frosts a little. The inspector shows its picture, title, what it is about, whose it is and Open.
- **Open** shows the thing itself: inside Egg as any published thing opens there, on the web in the world's own window over the scene. It counts as an open.
- Clicking a topic opens it. Escape, or moving, lets go.

## Who else is there

- **People who are not real** keep the world alive: alone and thinking, two talking, a group, some chasing each other round a topic. They walk in, stop, show a bubble with a drawn face, move on, leave. Each page makes its own; they are not sent.
- **A new thing is carried in.** For ten minutes after a thing is published, one of them walks to where it stands and says its title.
- **Signed in, you are seen.** A visitor who is not signed in flies, searches, reads and watches. They are not shown to others and cannot talk or share.
- **Arriving**, everyone looks at the pillar that matters most, each from a spot a little to one side, so two people do not stand in one another.
- **One window each.** The same person in a second window takes the place of the first; the first says so and comes back when it is looked at again.

## Talking and sharing

All of it is by distance. Numbers are in `WORLD_TALK` in `packages/schema/src/world.ts`.

- **Talk** is a bubble over your head for eight seconds, up to 160 characters. Nothing is kept. The nearest 20 within 180 read it; everyone further sees only that you spoke. A new bubble sends the old one drifting up. `/` goes to the field, Enter sends and gives the keys back to flying.
- **Reactions** are twelve drawn icons sent the same way, as often as five a second. Words: two a second, forty a minute.
- **Voice** is a microphone that walks with you: on or off. Loudness is distance on the ground: full within 7.7, then falling steeply to nothing at 96.
- **Share nearby**: your screen, your camera, your voice, or a game. It floats above your head, facing whoever looks. Everyone sees that it is there; the nearest 20 within 96 get the picture and sound. Sharing roots you to the spot and draws the circle on the ground.
- **Inside someone's circle you ask to join.** They say yes, and yours becomes part of theirs: unlisted, heard from their spot, ended when you walk out or they stop. They can put you out.
- **Live** lists every share that is rooted, whole world. Choosing one flies you to 18 from its host, facing it.
- **A game is a published thing people are in together** ([34-publishing.md](34-publishing.md)). Sharing one puts its picture above your head; whoever is near opens it and is in it with you. It is made the way every site is: by a hatchling. Inside Egg, New game asks the first hatchling for one. Nothing here takes a model key.
- **Sound and picture go straight between people** (WebRTC, the object only introduces them). No media service to rent or key to hold. Each share reaches at most 20.

## What the owner sees first

One window. The world behind a ring of light while it loads, then: a panel at the top left (who you are, and Talk, Share, Live, Search), nothing else. No heading, no instructions (E16).

Inside Egg the top right belongs to what is waiting for the owner and the bottom middle to the line they talk into, so there the inspector sits at the bottom right and the one line of notice above the talk line.

## Kept from sliding

- Confetti fills a box that follows the view, so a large world is not empty of it.
- The horizon rings stop growing before they pass what the view can reach.
- A place asked for ahead (a search result being flown to) stays loaded beside the person's own until they arrive.
- A share's screen is clicked to look at it; the bar that picks between one host's several screens is not built.
- A walking voice inside someone's circle joins by asking, like any other share; nothing offers it.

## As built

- Contract: `packages/schema/src/world.ts`. Worker: `apps/cloud/src/world/`. Page: `apps/cloud/world/`, bundled into `public/_egg` with the frame. App: `apps/web/src/views/published/World.tsx`.
- What is and is not proven: the last row of [12-build-phases.md](12-build-phases.md).
