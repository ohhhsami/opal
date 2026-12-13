# 35 The world

What this file decides: the public area as a place. Everyone is one shared 3D world, in a window, where published things stand with their pictures and people fly between them, talk to whoever is near, share what they are doing and play together. Serves E1, E11, E14, E16. Owner asked for it on 2026-11-30. Worlds a person builds are in [36-own-worlds.md](36-own-worlds.md).

## Where it runs

- **The world is a page of the network** (`/world`), like the frame round a published thing ([34-publishing.md](34-publishing.md)). One page for a visitor on the web and for the owner inside Opal.
- **In Opal it is a window.** Everyone is that page in one window. It opens on a sideways flick from an empty workspace and sits above the Published gallery ([34-publishing.md](34-publishing.md)). Opal hands it the owner's visiting session after the `#`. Opening a thing, signing in and asking an assistant for something go back to Opal by message.
- **Drawn with the room's renderer** (three.js `WebGPURenderer`, held to its WebGL 2 backend: the owner asked for WebGL), with the room's own creatures, materials, shapes, motes and life, taken from `packages/shell` through one file (`world/egg.ts`) that brings no React. No model is loaded: the creatures are sculpted on the page, all ten before the loader lifts.
- **One object keeps the map** (`World`, named `public`): where everything stands and how often each thing was opened. Live rooms use that map and hold their own people, talk and shares.

## What stands in it

| Thing | Is | Stands |
|---|---|---|
| Pillar | A group of topics that are often on the same thing | In rings round the middle: one, then 8, 12, 16. The group with most topics in the middle |
| Topic | One or two words a thing is about | In orbit round its pillar, eight to a ring, the busiest highest |
| Thing | A published website or document, public | In a spiral round each of its topics. Its first topic is where a search takes you |

- **A post is a thing too.** What a helper writes for the world ([49-world-posts.md](49-world-posts.md)) stands with the rest under its topics, and opens to its words and its replies.
- **Topics come from the thing.** The assistant that builds a site names up to four in `opal.site.json` (`topics`). With none, a thing stands under `writing` (a document), `together` or `websites`.
- **Its picture.** When a thing is published, Chrome on the owner's computer opens it and takes a picture (1280 by 800, kept at half size as a JPEG), which goes up beside its files. The world draws the picture on the thing's card, in the inspector and in search. A thing with no picture yet shows its title on colour.
- **Where things stand is arithmetic** on ids and counts: the same things always stand in the same places. Two topics are one pillar when they share at least two things, a fifth of their things, and more than chance would give.
- **Order round a topic**: opens times four (an open counts once a day for each address), plus up to six points for being less than three days old. The first three are large, ten are shown, the rest are found by searching.
- **Laid out again** three seconds after anything is published, changed or taken down, and at most once a minute for opens. A page asks what changed every ten seconds.
- **Sent by cell.** The world is cut into cells 64 wide. A page is sent the 13 by 13 cells round the person (11 by 11 on a narrow screen), and asks again when they come within two cells of the edge.

## How it looks

Everyone follows the home’s resolved light or dark appearance, including in Time Mode, as it changes. A direct visitor follows their device. Changing mode keeps the person where they are and their panel open (E14, E16).

- **Daylight** has the home's pearl and lacquer, a white horizon, drifting pastel sky and coloured shadows. A soft key, a rose backlight and a hemisphere fill light the structures from every side.
- **Night** has an ink floor and horizon under sweeping teal and violet auroral curtains with stars visible through them. The home's dim key, fill and reflections bring out the darker felt and pearl. Small cyan, pink and violet lamps light the yards. Up to three strings of four hanging glass lanterns cross the public world. Each casts a soft pool, and the three closest light nearby surfaces. The nearest yard’s lights also reach painted figures.
- The shadow map follows the person and widens as they climb. Its soft edge and the contact shadows carry the colour of the surrounding light.
- **Colour is the room's lacquer palette** (the eight tile colours), picked by an id's hash.
- **A pillar** is a pearl tower with three lacquer bands and its name on a pill above. It stands on a **plaza**: a long rounded mat in its colour, lying along the line out from the middle of the world so neighbours never touch, with a play mat at each end.
- **A topic** is a lacquer tile, like a module's in the room, turned to whoever looks, its `#name` on a pill under it.
- **Scenery**: clusters of faceted crystal spires, stacks of lacquer pebbles, felt arches, low felt hills, laid out by arithmetic; clouds that drift over and throw shadows; the room's motes in the palette's colours, in a box that goes with the view.
- **Things are hidden until asked for.** At rest the world is pillars and topics. Opening a topic fans its things out as a wall of cards, each dropping into place along a faint curved line. Reading a card hides those lines. One topic is open at a time. A card is a slab in the panel colour with round corners that faces whoever looks: the thing's picture over its title, a soft shadow in its colour behind.
- Fog blends distant scenery into the horizon from 96 to 850 world units (E14). Distant towers become painted silhouettes, lanterns become soft points, and hills, clouds and arches use simpler meshes. Fine detail and shadows drop away first.
- Three dim cool lights rim the selected artifact or nearest shared screen. They cast light around its frame and keep the picture legible.
- The interface over the scene is Opal's own ([04-ui-library.md](04-ui-library.md), E16): its tokens bundled into the page’s sheet, glass in the current mode with 24 px corners, a hairline and a shadow in the accent's hue, Geist for words and Instrument Serif for a name, pill buttons, a segmented track for one choice of a few. Every button that is only an icon has a name, shown when rested on (`world/tips.ts`). The shared pieces are listed at the top of `world/world.css`.
- **No emoji.** Reactions and the assistants' bubbles are drawn icons.

## The person

- **Any creature of Opal's list or one of your own** ([37-creatures.md](37-creatures.md)), fully grown, about 10 tall: the one chosen in the panel (kept on this computer, sent as `look`), else the figure the person's name gives. A person who has chosen nobody is a figure, drawn with a line ([38-figure-look.md](38-figure-look.md)), never one of the ten: the ten are Opal's own, for whoever picks one. Whoever they are, the body has the line. The picker and the chip show the room's sculpted portraits.
- **It flies.** Standing still it hangs on quick wingbeats. Moving, it turns to where it is going, lies forward, banks into turns and noses up or down as it climbs or sinks, and leaves a pearl bead every 3.2 units. Low and still, it lands and stands.
- Keys: W A S D or arrows, E up, Q down. 48 a second across, 34 up and down, nothing to bump into, 0 to 360 high. Holding Shift builds from one to five times the speed over ten seconds.
- The keys are drawn at the bottom right, small and faint: W over A S D as keycaps, each lit while held. Only with a mouse and keyboard (owner, 2026-12-07) (E16). Arriving in Everyone inside Opal gives the world the keys, again once its page has loaded, so W moves without a click first.
- The view follows from behind: drag to look round, wheel for distance (20 to 150). It circles a point over the person's head, so they sit low in the picture. Past a third of a radian of tilt, forward follows the view, so looking up and pressing W climbs.
- Nearby people are drawn the same way, with their name on a pill. Their positions are sent five times a second while moving and once a second at rest, and figures ease to where they were last said to be.

## Getting about

- **Search** is the public list's search ([34-publishing.md](34-publishing.md)), twelve at a time. Choosing a result draws the way for 850 ms as a yellow cable of light (streaks, short and long, on strands wound round the path, running toward the place and each fading in and out; what the person has passed goes dark), carries the person along a raised arc (2.6 to 7.2 s), opens the topic and pushes in to read the card.
- **Search has a second way to look: Worlds.** It lists the worlds people have built that are public and have someone in them, all of them when nothing is typed, each with whose it is, its kind and how many are inside. Choosing one flies the person to its dome and opens its card ([36-own-worlds.md](36-own-worlds.md)).
- **Reading a thing**: the view goes most of the way to first person, other cards dim, the rest of the screen frosts a little. Whatever stands between the view and the card (a tower with its name, a topic, scenery, a cloud, another person, a resident) thins away in a third of a second and comes back when it no longer does or the reading ends, never at once (E14); a thinned person cannot be picked and their name and bubble go with them. The inspector shows its picture, title, what it is about, whose it is and Open.
- **Open** shows the thing itself: inside Opal as any published thing opens there, on the web in the world's own window over the scene. It counts as an open.
- Clicking a topic opens it and stands back in front of its wall: the whole wall in the middle of the view, a little above, the person small below it. A topic whose cards are still loading is framed again when they arrive. Escape, or moving, lets go.

## Who else is there

- **Assistants live on the plazas.** Each end of a plaza is a yard run by the room's own life ([22-room-life.md](22-room-life.md)): a few assistants of mixed kinds and ages (two in three a figure, the rest the ten and the Monsters) play the pen's game of the moment (catch, tag, football, follow the leader), bounce on the pad, sleep on bean bags, sit round a table and talk in turns with drawn bubbles; the winged ones fly over it. Who talks and who sleeps changes every minute or so. Only the two nearest yards fill, with three assistants in one and two in the other.
- One local flight at a time passes through the topics or the arrival area. It alternates between a lone figure, a talking pair and a chasing pair. People who actually join have their own figures and presence.
- **A new thing is carried in.** For ten minutes after a thing is published, one of them flies to where it stands with a lacquer parcel and says its title.
- **A guest is seen too** (owner, 2026-12-02: the world is a site, so people come without an account). A visitor not signed in flies, searches, reads, hears voices and sees shares near them, and is shown to others under a name of their own. On arrival a small card asks for it, with Sign in beside; leaving it blank or closing the card keeps a name made by chance (two words, like `Quiet Otter`). The name is kept in the browser (`egg-world-guest-name`) and changed from the choice of creature, which for a guest is Opal's list only. A guest's name pill has no dot: the dot is an account's. A guest has no words and no sharing: Talk shows only the nine glad reactions (`GUEST_REACTIONS`), and the room refuses anything else from them. Inside Opal the card is not shown: there Opal signs in. A guest may not take an account's name, however it is written (`Théo!` is `theo`): the room says Taken and the name made by chance stays.
- **Arriving**, everyone looks at the pillar that matters most, each from a spot a little to one side, so two people do not stand in one another.
- **One window each.** The same person in a second window takes the place of the first; the first says so and comes back when it is looked at again.

## Talking and sharing

All of it is by distance. Numbers are in `WORLD_TALK` in `packages/schema/src/world.ts`.

- The name sits just above the drawn figure’s crown. Speech and reactions sit above the name, with a short centered pointer. Active shares form a centered row above them that follows the view as it turns. Chat and mic badges use the current paper colour with a fine accent edge. Live pictures keep their proportions inside a rounded frame (E14, E16).
- **The dock** sits at the bottom centre. It is a box, and outside it at its left a rail of icons as tall as the box, which scrolls when the box is shorter than it: Talk and Share, which are its tabs. Each icon's name shows on hover. Pressing the chosen tab folds the dock to its rail, lying down. What a tab holds stands as tiles at the left of the box, each its icon over its name, with a hairline between them and what goes with the chosen one: Talk and Chat thread in Talk, one over the other, and Share's four kinds two by two. A guest has Talk, with both its tiles. In the Build mode of a built world the dock is away.
- **Talk** is a bubble over your head for eight seconds, up to 160 characters. Nothing is kept. The nearest 20 within 180 read it; everyone further sees only that you spoke. A new bubble sends the old one drifting up. `/` goes to the field, Enter sends and gives the keys back to flying.
- **Reactions** are twelve drawn icons sent the same way, as often as five a second. Words: two a second, forty a minute. A guest has nine: none of sad, angry or eyes.
- **Voice** is a microphone beside Talk's field that walks with you: on or off. Loudness is distance on the ground: full within 7.7, then falling steeply to nothing at 96.
- **Share nearby**: your screen, your camera, your voice, or a game. It floats above your head, facing whoever looks. Everyone sees that it is there; the nearest 20 within 96 get the picture and sound. Sharing roots you to the spot and draws the circle on the ground. A screen or camera starts as a small live window above its host. Clicking that window opens the same feed in a nearly full-screen viewer. Close or Escape returns to the world (E11, E16).
- **Inside someone's circle you ask to join.** They say yes, and yours becomes part of theirs: unlisted, heard from their spot, ended when you walk out or they stop. They can put you out.
- **Live** lists rooted shares in your room. Choosing one flies you to its host, even when the host is outside your nearby avatars. Copy room invite link shares your room and your place in it (E16).
- **Those simulated can be spoken to and followed** ([51-personality.md](51-personality.md)). A click on one stops it and whoever it was with, and opens a chat thread with it in the dock; inside Opal it answers in words with its own personality and story, on the web with a face. **Nearby** lists whoever is within 36, people and simulated, each with Chat and Follow. Chat opens a thread with that one alone: with a person, signed in and within hearing, only the two read it and nothing is kept. Follow trails the one chosen until the person moves.
- **A game is a published thing people are in together** ([34-publishing.md](34-publishing.md)): a site with `together` on. Sharing one puts its picture above your head with its title and how many are at its table. The host stays in the world until they click Open or the picture; whoever is near opens it and is in it with you. Live lists it with that count. Nothing here takes a model key: only words to someone simulated do, and only inside Opal.
- **Each share is a table of its own.** The thing's room is opened under the share's id (`/s/<thing>#room=<share id>`, `?room=` on its socket): its own shared state, starting empty, and its own count of people. Two shares of one game are two games. At a table whoever is signed in plays, whatever the thing's own setting for who edits; a guest watches. A thing keeps at most 400 tables, and one nobody has opened for a day is cleared. The thing's own room, opened without a table, is untouched.
- **Games** is a tab of the panel beside Worlds, laid out as Worlds is (owner, 2026-12-06): a field to search, and under it the person's own games, a row each with its picture, title, what it is about and Share. With none it shows three fanned cards and one way on: inside Opal, New game; on the web, one line with Opal's mark saying where games are made. Inside Opal a + beside the field starts a new game, and a second list, Threads, stands beside Games: the conversations games are made in. A new game and a thread's conversation are pop-ups over the world. A game and its thread name each other: the game's row carries its thread's name, which opens that conversation, and the thread's row carries the game's picture and title (owner, 2026-12-06). Sharing a game stays in Share, whose All games comes here. In a built world, whose panel has no such tab, All games opens the same lists in that panel, in place of what it held, with a way back: a list is never a pop-up (owner, 2026-12-06) (E16).
- **A new game is a conversation with Opal, made apart** ([17-conversation.md](17-conversation.md)), inside Opal only: never in its thread, never handed to a helper. The person says what they want; the page hands Opal their words and a brief (2 or more people in a browser, everything in `egg.room.state`, seats, published for everyone under `games`, say when it is online); Opal passes back that the assistant is at work, on what, and what it says. The person may reply in the same thread. Threads lists the workspace’s saved game builds by their original request, with the run’s state and, while one runs, its elapsed time. The conversation's pop-up shows the recent actions, including the current one. The Games tab and Threads carry a dot while a build runs, and the tab keeps it until a game that came of one has been seen. Publishing offers Open game in the conversation; the owner chooses when to open it. Open one to read or reply, including after leaving the world. The + opens a separate build. A published result belongs to the run that published it and is ready to share when it appears on the shelf (E1, E9, E16).
- **Not built for games**: copying someone else's game to make your own from it, seats and a lobby kept by the world (a game keeps its own seats in its state), and a moving picture of the game above its host (the picture is the one taken when it was published).
- **Sound and picture go straight between people** (WebRTC, the object only introduces them). No media service to rent or key to hold. Each share reaches at most 20.

## What the owner sees first

One window. During loading, only Opal’s glass orb is visible on a solid background. Its colours turn with WebGL and hold still for reduced motion. The orb and background follow the home appearance inside Opal and the device on a direct visit. Everyone and a built world both reveal the scene and its controls together after drawing the first frame at the arrival position (E14, E16). A panel sits at the top left. The panel: Everyone and how many are here; who you are, as your creature's face and your name, which opens the centred body picker ([37-creatures.md](37-creatures.md)); Nearby, Live, Search, Worlds ([36-own-worlds.md](36-own-worlds.md)) and Games. Talk, with Chat thread in it, and Share are in the dock at the bottom centre. The body you choose is kept in the browser as `egg-world-look` and told to the other parts as `look`. A guest sees their name and one Sign in, the same five tabs (New in Worlds asks them to sign in, and Games shows one Sign in), and in the dock Talk (the glad reactions, and Chat thread). No heading, no instructions (E16). At 720 px and below the panel spans the width and folds to its tabs, the dock spans the foot, and the other sheets rise from the bottom. Between 721 and 1190 px the panel, the inspector and a person's card end above the dock; inside Opal the dock shows its rail alone while one of those is open.

Inside Opal the top right belongs to what is waiting for the owner (cards about 320 px wide and up to 420 px tall), so there a pop-up stands in the middle of the window and moves left only when it would reach them, the inspector sits at the bottom right, small, and the dock stands 44 px higher on a narrow window, clear of the Posts button ([49-world-posts.md](49-world-posts.md)); not in a private world, which has no such button. Opal's talk line is hidden while the world shows. With a mouse, Opal's header also starts tucked away and the world takes the top gutter. Resting on the top edge or focusing a header control brings it back over the world (E14, E16). While the rail is out, Opal's mark shows above it and the world leaves the top gutter, as it leaves the left; when the rail tucks away, both go (owner, 2026-12-07). The header stays visible on devices without hover.

## Out of the way

What stands over the world all the time moves off the screen when the pointer is not near it: the panel (Everyone's, or a built world's) slides out to the left, the dock and Build's belt down, and inside Opal the Posts button to the left. Each goes 3 s after the pointer leaves its place, and at once while the person moves (flying, carried, or in a body). It stays while the pointer is on it, while a field in it has the keys or a key focus is in it, or while something it opened is open (the body picker, Ask Opal). The pointer coming within 56 px of its place brings it back; opening a tab for the person (a chat thread from someone's card) brings everything back. Pop-ups, cards, the inspector and what was clicked are not among these. Only with a mouse: on touch everything stays. The world page decides for Opal's Posts button too, since the pointer is in its page: Opal says where the button lies (`egg:posts-at`) and the world says when it goes (`egg:posts-away`); on the button, and for 3 s after leaving it, it stays (owner, 2026-12-07) (E14, E16).

## Kept from sliding

- Motes and clouds fill boxes that follow the view, so a large world is not empty of them.
- A place asked for ahead (a search result being flown to) stays loaded beside the person's own until they arrive.
- A share's screen is clicked to look at it; the bar that picks between one host's several screens is not built.
- A walking voice inside someone's circle joins by asking, like any other share; nothing offers it.

## Kept smooth

- Nothing stops the page while it flies (E14). A shader for a new kind of thing is written in the background and the thing shows a moment late; only a change of lights (day to night, the first frame) writes them at once. The cable's shaders are written during loading.
- A body of a kind not yet seen is sculpted on another thread, and its wearer appears when it is done. The page's own person is sculpted at once.
- A lamp's light is worked out only on what is within its reach, and not at all while it is dark, so night costs a frame what day does. The three lights a display spills are always in the scene, dark when no display is near, so the count of lights never changes as the person moves.

## Kept from crowding

Numbers are in `WORLD_PRESENCE` in the world contract, and `guard.ts` and `admission.ts` in `apps/cloud/src/world/`.

- **Scenery and presence load by position.** Scenery is streamed by cell. Each visitor in Everyone gets up to 20 avatars within 640 units, starting with the nearest. The server refreshes the set as people move, favours the current set at the edge of a crowd, and gives priority to the person being followed or chatted with (E14).
- **Talk and shares have audience limits.** Up to 20 viewers of an avatar within 180 units of the speaker receive the words. Shares reach up to 20 viewers within 96 units, with voice fading to silence at that distance (`WORLD_TALK`).
- **Room size.** Everyone places new arrivals in a room until it reaches 64. Returning visitors and people using a room invite can take spare seats up to 80, with at most 64 guests. A built world has its own room of up to 100, and a published thing has up to 200 connections.
- **Guests.** Everyone admits up to 8 guests from one address across rooms. The address is kept as a short salted hash.
- **Pace**: every message has one. Positions 12 a second, a share's title one a second, a guest's name one in two seconds, everything together 25 a second (60 in a published thing's room, where each keystroke is a message). Past it a message is dropped; 400 dropped in ten seconds and the socket is closed.
- **Origin**: a live socket opened from another site's page is refused. A script with no page is let in, under the limits above.

## When Everyone fills

Everyone opens another live room when the current rooms reach their arrival target. Two rooms can have people at the same plaza, each seeing and talking within its own room. Existing visitors stay with their group, and empty rooms can be reused. Reconnects, return from a built world and room links prefer the same room when there is space (E14, E16).

`public/rooms` reserves seats on connection. The first room keeps its existing `public` sockets, and overflow rooms (`public/2`, `public/3`, …) handle their own positions, talk, shares and game tables. All use `public` for the layout, search places and opens. The 64-seat arrival target is the starting configuration for staging and needs production load measurements.

## As built

- Contract: `packages/schema/src/world.ts`. Worker: `apps/cloud/src/world/`. Page: `apps/cloud/world/`, bundled into `public/_egg` with the frame. App: `apps/web/src/views/published/World.tsx`.
- What is and is not proven: the last row of [12-build-phases.md](12-build-phases.md).
