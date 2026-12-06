# 37 Creatures of your own

What this file decides: a creature as a document, so an assistant can make one when asked: a body for the person in the world, and a body for an assistant. Packs of ready creatures. The moves every creature has. Serves E1, E7, E9, E14, E16. Owner asked for it on 2026-12-01. The look of a person's own figure is in [38-figure-look.md](38-figure-look.md).

## A creature is a document

- **One JSON document** says a whole creature: its solids (melted together, as the ten are), its paints, eyes, mouth, limbs, tail and wings, its flat parts, its look, and how it moves. The ten creatures of the room are the same thing written in code.
- **Clamped, never refused**, as a scene is ([36-own-worlds.md](36-own-worlds.md)): a number out of range is brought in, a list too long is cut, an unknown field is dropped. What was wrong is said back, so an assistant fixes it and writes again.
- **Looked at, too.** What numbers cannot show is measured and said, and changed by nobody: a solid that touches nothing, one that will not show, eyes with no body behind them. One or two rounds of this is the budget ([14-research-notes.md](14-research-notes.md)).
- **Sculpted on the page.** No model file is loaded and nothing is fetched but the document. A document is small enough to send to everyone near.
- **It need not be an animal.** A body may have no legs, hands that float, a head and nothing else, flat parts that face the viewer. What it lacks, its moves do without.
- **A reference** names a creature anywhere one is chosen: a pack creature by its name (`fox`), a made one by `own:<id>`. An unknown reference, or none, is the figure its seed gives (below, Packs).

## Packs

Two lists and no more (owner, 2026-12-02): everything Opal brings is one list, and what was made is the other.

| List | Is |
|---|---|
| Built-in | Three kinds together, in this order. **Animals**: five sculpted animals. **The Monsters**: small collectable monsters of Opal's own invention, in the manner of the monster-collecting games and cartoons of Japan: one clear idea each, an element, a strong silhouette, a form for every stage, so growing is evolving. **The figures**: drawn bodies of every kind, in the outline look ([38-figure-look.md](38-figure-look.md)), the odd ones first |
| Yours | What an assistant made for this owner |

- Clicking a helper's portrait or the player's name in the world opens a centred body picker. Built-in and Yours stay in tabs, with names under the portraits and search for finding a body (E9, E16, E18). Each visible tile loads a 128 × 128 PNG framed from the visible body. Built-in figures have a second PNG for the dark studio. A custom body’s saved portrait sits on a pale tile at night. Tiles shimmer until the PNG appears. Scrolling brings the next pictures into view. The pickers never render a body. Run `pnpm creature:thumbnails <creature-id>` for every built-in body added or changed and keep its PNG and the updated index (E14, E18).
- A creature is drawn in the look its own document asks for wherever a body is made: a figure is drawn with its line and flat parts in the room as in the world. The ten and the Monsters ask for none, and are felt in the room. In the world every body is drawn with the line, the ten, the Monsters and the plaza's assistants too (owner, 2026-12-03): each in the outline look, with everyone's pen where its document names none.
- Nothing in either list copies a character that exists. The Monsters and the figures are new designs.
- **Opal has no body** (owner, 2026-12-03). It is an orb ([22-room-life.md](22-room-life.md), In front of you), its face is a small orb, and `creature` refuses to write or keep a body or a voice for it.
- **With nothing chosen, a helper is a figure** (owner, 2026-12-02): every helper, those already in a workspace too. Which one follows from the workspace's name and the assistant's id, so it is the same in the room, on the rail, in portraits, as the cursor and as the picker's current choice. Every figure is scored against that seed and the highest is it (`figureFor`), so a figure added to the list takes only the assistants it wins and the rest stay who they were. At the workspace stage it is still a workspace. Its voice stays cute ([39-voice-tone.md](39-voice-tone.md)).
- **Every built-in body has a personality and a story** ([51-personality.md](51-personality.md)): a helper has its body's personality unless another is chosen, and the story is what one simulated in the world answers from. A body added to the list ships with both.

The built-in list and automatic selection omit the retired bird bodies and egg-themed figures. Old saved references still resolve to neutral built-in bodies (E14, E16).

## Looks

- **Felt**: the room's own material ([15-spatial-shell.md](15-spatial-shell.md)). An assistant's body is felt unless its document says otherwise.
- **Outline**: flat colour, a coloured line round the whole figure, flat drawn parts beside solid ones ([38-figure-look.md](38-figure-look.md)). A person's made figure is this unless they ask otherwise.
- A look is two things and no more: the materials a creature is made with, and one pass over the finished creature. A look never changes how a creature is built or moves.

## Moves

- Every creature has the same named moves, so any creature can be shown doing any of them: stand, walk, run, fly, jump, wave, cheer, dance, sit, sleep, talk. The list is `CREATURE_MOVES`.
- A move says what it means, not which limb does it: a wave with no arm is the whole body leaning from side to side, a walk with no feet is a hop or a glide, a cheer with no hands is a turn in the air. With no arms the whole body is the gesture, so its rocking and its leaving the floor keep their shape however stiff the creature is tuned.
- **What is drawn and not sculpted does them too** (`pets/act.ts`). A figure with no body to see (`bare`) sinks shorter and wider to sit and lies down on its side to sleep, in the picture, whoever looks. A card that faces whoever looks turns edge on and back when its creature spins. A swarm is thrown wider as its creature leaves the floor or speaks, comes halfway down to sit, and settles on the floor to sleep. One on long legs sits down on the floor with them out in front, to sit and to sleep.
- **One with no mouth still talks**: three short strokes over its head, in its line's colour, come and go with the words. Only on one written as a document; the ten are as they were.
- **A creature is not finished until every move shows on it**, each unlike standing and unlike the others (owner, 2026-12-03). One rule measures it with no GPU (`pets/shows.ts`, `unshown`): where the edges of everything it is drawn with are, moment by moment, as parts of its height. The test holds the ten, the Monsters and every figure to it; an assistant's creature is put through it when it is written, and told which move does not show (`inspect.ts`). Its cursor has to read as it too ([17-conversation.md](17-conversation.md), the cursor; `demo/wisps.html`).
- Jump, wave and cheer can be done once and over (`CREATURE_ONCE`); the others go on until another is asked for. A wave or a talk goes on over a walk or a flight; the rest take the whole body. A move asked for by name is done on the floor, but for flying.
- A document tunes them (its gait, how much it bounces, how fast, how it holds itself), so two creatures do not move alike.
- The room's life and the world's flight drive a made creature exactly as they drive the ten.

## Making one

Nothing here takes a model key: an assistant makes it, on the owner's own agent ([05-agent-runtime.md](05-agent-runtime.md)). Inside Opal only. Made apart ([17-conversation.md](17-conversation.md)): a conversation of its own about this one creature, opened when Make is pressed, never the assistant's thread and never handed to a helper. A body is made by the assistant whose body it is; a figure by Opal.

1. **Ask.** One field: what should it be. Said or typed.
2. **Ideas first.** The assistant answers with three, each one line of its reply: a name, three words, its colours and its shape. The owner picks one, or says more and gets three again. Nothing is sculpted until one is picked.
3. **The creature.** A name-only pick carries the design conversation into sculpting. Before a candidate reaches the turntable, a fresh turn of the helper’s model checks its front, three-quarter and side views against the request and chosen suggestion (E14). If images are unavailable it checks the clamped geometry and paints. A mismatch goes back to the sculptor for correction. Only a passing revision appears. The PNG view shows the 128 × 128 portrait that Keep saves with this revision. A helper also has a Wisp view of its fitted liquid cursor. Under the body, pressing a move plays it. A helper’s Room tab also previews writing, playing, calling, speaking and listening from its room rig (E9, E16). Drag turns it. For an assistant's body, the turntable also shows its voice ([39-voice-tone.md](39-voice-tone.md)).
4. **Change or keep.** The owner says what to change in the same conversation and it is made again in front of them, or presses Keep. Until Keep nothing is theirs and nothing is sent anywhere.
5. **Its voice.** Only for an assistant's body that is not one of Opal's own: the assistant asks what it should sound like and shows the voice picker, cute first, each voice heard saying a greeting and a sentence ([39-voice-tone.md](39-voice-tone.md)). An Opal creature stays cute and nothing asks.

- **The `creature` tool**: lists the owner's creatures, reads one, writes one, removes one. A write returns a draft, measured feedback and a rendered sheet when the local browser is available.
- **The make-a-creature skill** says how a document is written, what makes a figure read at a glance, and the two looks.
- The same four steps make a person's figure and an assistant's body. Only where it starts and the look differ.

## Where it is kept

- **An assistant's body** is the workspace's: `creatures/<id>.json` in the definition, through the gate ([11-git-and-history.md](11-git-and-history.md)). The assistant's `species` becomes a reference.
- **A person's figure** is the account's, on the network, so others see it: the document by id, and the account's chosen reference as `look`. A page asks for a document it does not hold, once, and keeps it.
- An owner keeps up to 50. A document is at most 64 KB.
- A custom body's thumbnail is drawn once when it is kept or imported, and stored with its document. Older bodies without a thumbnail show their name and an empty preview.

## Taking, giving, and going by

Owner asked on 2026-12-02: take another person's figure from the world when they let it be taken, and make a creature by going by one already there, or by any 3D model.

- **Closed unless opened.** A made creature says `open` or not. Its owner switches it, one switch on the creature. Closed is how it starts.
- **Taking.** On an open figure in the world, one button takes a copy. It lands in Yours as the taker's own: no id until kept, closed again, and it says what it was made after and whose that was (`after`), a credit that stays through every change.
- **What a lock this is.** Everyone near already holds the document, because that is how a figure is drawn. `open` is what Opal offers and refuses, not a secret kept.
- **A file.** Any creature the owner holds can be saved as its document (`.creature.json`), and as a model any 3D program reads (GLB) with each move in it as a clip. The model is the felt creature in plain colours: the outline and the pearl are drawn by Opal and are not in a file. Another's figure can be saved only when it is open.
- **Going by something.** When making one, the owner may give the assistant something to go by: a creature they hold (their own, a taken one, a pack creature), or a 3D file dropped in (glb, gltf, vrm, obj, stl, ply, fbx). The assistant is handed pictures of it from four sides, its outline as a grid, its colours by share, how wide it is at each height, and, for a model, a rough of it written as a document. A creature's own document is handed as it is.
- **Looked at, not taken.** A model becomes a creature only by being written: nothing of a file is kept but what the assistant wrote. What the owner brings is theirs to answer for; the packs still copy nobody.
- The same pictures and measures are there for the assistant to look at what it has just written, which is the round of looking above.

## Who builds what

Five threads. No two write the same file. The first three start together; the last two start when the format has landed.

| Thread | Owns | Writes |
|---|---|---|
| Format and engine | The document, its clamps, sculpting a document, moves by name, packs and references in the shell, the turntable | `packages/schema/src/creature.ts` and `creature-solid.ts`, `packages/shell/src/scene/objects/pets/**` (but `monsters/`), `packages/shell/src/types.ts`, `portraits.ts`, `creature-stage.ts`, `creature.ts`, `index.ts`, both `package.json`, the shell's tests and `demo/pets.*`, `demo/creatures/`, this file |
| Figure look | The outline look: materials, the line, flat parts, proven on the ten | `packages/schema/src/creature-look.ts`, `packages/shell/src/scene/objects/looks/**`, `packages/shell/demo/looks.*`, [38-figure-look.md](38-figure-look.md) |
| Monsters | The Monsters pack | `packages/shell/src/scene/objects/pets/monsters/**`, `packages/shell/demo/monsters.*`, `packages/shell/test/monsters.test.ts` |
| Making one, in Opal | The tool, the skill, keeping, the thread, the turntable, packs in the picker | `apps/daemon/**`, `apps/web/**`, `packages/schema/src/hatchling.ts` |
| Figures in the world | Keeping a figure on the network, sending it, drawing others', the picker and the ask from the world | `apps/cloud/**`, `packages/schema/src/world.ts` |

- Taking and giving: the engine thread built the flag, the copy, the files, reading a model, and the pictures and measures. Figures in the world keeps `open` with a figure, shows Take and Save on an open one and refuses on a closed one. Making one, in Opal puts Save and the open switch on a creature in Yours, takes a dropped file or a chosen creature as what to go by, and hands the assistant its notes and pictures through the `creature` tool.
- What joins them: `clampCreature`, `CREATURE_MOVES` and the reference from `@egg/schema`; from the shell, making a creature from a reference or a document, with a look, and playing a move by name; from the look, its materials and its one pass.
- `README.md`, `12`, `13`, `14` and `16` of the plan are shared: add a row or a section of your own with one edit, never rewrite them.

## As built

Format and engine, 2026-12-01. Everything below is in the code and tested. The Monsters, the outline look, making one in Opal and figures in the world are their own threads'.

### The document (`@egg/schema/creature`, no zod)

One unit tall, standing on y = 0, +z its front, +x its right. A pair is written once on +x.

| Field | Is |
|---|---|
| `body` | Up to 24 solids melted in the order written. A solid: `kind`, its numbers, `colour`, and optionally `name`, `melt`, `mirror` |
| Kinds | `ball` (`at`, `r` or three radii, `tilt`), `limb` (`a`, `b`, `ra`, `rb`), `box` (`at`, `half`, `round`, `tilt`), `cone` (`a`, `b`, `ra`, `rb`, `round`: flat ends, so also a cylinder), `ring` (`at`, `r`, `thick`, `tilt`) |
| `head` | `pivot` and up to 16 solids: a head that nods on a neck. Left out, the head is part of the body |
| `paints` | Up to 24 shapes of colour laid on the surface (`soft` is the edge) |
| `eyes`, `mouth` | `{ x, y, r }` set on the front surface (`x` 0 is one eye) and `{ y }`. Both optional |
| `arms`, `feet` | `{ pivot, tip, float, parts }`, up to 6 solids. `float` hangs in the air and follows. Both optional |
| `tail` | `{ pivot, speed, swing, parts, paints }` |
| `wings` | `{ at, size, colour?, tip? }`: pearl with no colour. Left out, it flies without |
| `collar` | The height of a collar in the workspace's colour |
| `move` | `gait` (trot, amble, stride, waddle, scurry, hop, glide) and `speed`, `bounce`, `sway`, `swing`, `squash` (each 1 when left alone), `lean`, `hover` |
| `trail` | What it leaves behind it as it moves ([22-room-life.md](22-room-life.md), Traces): `shape` (dot, square, triangle, diamond, plus, dash, chevron, arc, zigzag, drop, petal, or the ribbons flag, streak, track), `fill` (solid, line, soft), `way` (stay, rise, fall, scatter, orbit, step, swell, tumble, flicker, weave), `floor`, and `size`, `rate`, `life`, `spread` (each 1 when left alone), `colours` (three at most). Left out: one that follows from its body |
| `sizes` | Its height at stages 1 to 4 |
| `open`, `after` | Whether others may take a copy, and what it was made after (`{ name, by? }`) |
| `look` | The look's own ([38-figure-look.md](38-figure-look.md)); its flat parts hang from `CREATURE_ANCHORS` |

- `clampCreature(raw) -> { doc, fixed }`. It reads text or an object; brings one written at any size to one unit tall, on the floor, in the middle; brings each number into range and names it; moves a pair to the right; gives a limb a pivot and a tip; picks a gait the body can do; turns grey into a little violet (Opal has none); passes on what the look's clamp said. Clamping a clamped document changes nothing.
- `inspectCreature(doc) -> string[]` (`@egg/shell/creature-check`, plain numbers, runs in the daemon): the measured look described above.

### The shell

- `Form` only gained optional fields (`tune`, `sizes`, `boxes`, `Limb.float`, `eyes.none`, `wing.none`, `wing.size`) and three gaits. A limb with no parts is a limb the body has not. The ten, and Monsters written against the old `Form`, are untouched.
- `compileCreature(doc) -> Form`. `sculptForm(form) -> Sculpt`. New solids in `sdf.ts`: `box`, `cone`, `ring`.
- `makeCreature(refOrDoc, stage, mats, { look?, lookDoc?, phase?, seed? }) -> Made`: `{ group, tick(t, mood), play(move | null, once?), playing(), anchors, height, ref, known }`. It calls the look's `materials` before building and its `dress` once after.
- `makePet(ref, stage, mats, phase)` is the same thing without a look, and now takes any reference; `Species`, `SPECIES`, `speciesFor` and `sculpt` are as they were. `RoomObject.species` may hold any reference, so the room draws a made assistant with no other change.
- **Anchors**: all eight, always. At rest each one's own frame is the creature's (one unit tall, on the floor, facing +z), so a part is placed by where it is on the creature and the anchor only says what it moves with.
- **Lists** (`packs.ts`): `packs()` lists Built-in (the ten, the Monsters, then the figures of `pets/figures/`, each entry saying which it is from) and Yours. `resolveCreature` says `from` (`ten`, `monster`, `figure`, `made`) beside `pack`. `makePet` and `makeCreature` draw a document in the look it asks for (`looks/worn.ts`). `registerCreature(doc)`, `forgetCreature(id)`, `ownedCreature(ref)`, `onCreatures(fn)`. `resolveCreature(ref, seed?) -> { ref, pack, known, doc? }`: a reference the page does not have, or none, comes back as the figure `figureFor(seed)` gives, with `known` false. `figureFor` is exported once (`@egg/shell`) and is what the room (`Roamer`) and the page (`apps/web/src/species.ts`) both ask. `sculptCreature` keeps one sculpture by reference for the ten, by reference and stage for a Monster, by document for a made one; `dropCreature(doc)` gives one back.
- **Moves** (`moves.ts`): each is a pose from moment to moment, written against what the body has. A new move starts from whatever pose it found, over a quarter of a second, so any move can cut into any other. Where a hand goes is said outright, so an arm already held up has less far to turn. Tuning shapes every pose; floating hands arrive a moment after the body.
- A creature at stage 3 or 4 is on the wing unless its mood says down, wings or none; `hover` is how high it stands; asleep it comes down.
- `creaturePortrait(refOrDoc, look?)`, `forgetPortrait(ref)`.
- `mountCreatureStage(canvas, { stage?, accent?, spin?, still?, webgl? }) -> { ready, set(refOrDoc, look?), play(move), face(angle), creature(), dispose() }`: no framework; drag turns it; a document given to it is dropped when replaced. `@egg/shell/creature` is the door with no React in it.
- The world's door (`apps/cloud/world/egg.ts`) has the new names; the world page still bundles, with no zod.

### Taking, giving and going by (built 2026-12-02)

- Document: `open` (false unless true) and `after: { name, by? }`. `copyCreature(doc, by?)` is the taker's copy. `CREATURE_FILE` is the file's ending and type.
- `creatureText(doc)`, `fileName(name, ext?)`, `saveFile(name, data, type?)`.
- `creatureGlb(refOrDoc, { stage?, moves?, fps?, accent? }) -> ArrayBuffer`: every piece named (`body`, `hips`, `head`, `armR`, `footL`, `tail`), vertex colours, one clip a move, sampled 24 times a second from the creature itself; what a file cannot hide is shrunk to nothing instead. 1 to 2.2 MB, made in a quarter to half a second.
- `referenceOf(refOrDoc, look?)` and `referenceFromFile(file, name, { up?, turn? }) -> Reference`: `{ name, kind, size, colours, bands, front, side, views, notes, doc?, rough? }`. `views` are four PNGs (front, left side, back, a little turned); `notes` is all of it in words for an assistant. `readModel` reads the file; Draco-packed and many-file glTF are refused in plain words.
- `describeCreature(doc)` (also from `@egg/shell/creature-check`), and in `measure.ts`: `silhouette`, `palette`, `bands`, `roughCreature`, all plain numbers.
- `picturesOf(build, views?, size?)` in `portraits.ts` draws anything from the four sides in the portrait studio.
- Proven in headless Chrome: a sample, a winged sample and one of the ten saved as GLB and read back by three's own loader (eleven clips, named pieces, colours), then read again as "any 3D file" and as a hand-written OBJ; its rough stood on the turntable. `demo/pets.html` has Save, Model, Go by and Open, and takes a dropped file.
- A rough is one ball for each height. It is somewhere to start, not a likeness: it has no limbs and no face, and wings or a held-out arm joined to the trunk make it wide.

### Proven

- `pnpm typecheck` passes, and so do the schema's and the shell's tests. Clamps: junk in, a creature that sculpts out, each change named, and idempotent. Compiling each sample. Every move on a body with no limbs, each unlike standing and unlike the others. Every move on every one of the 177 (the ten, the Monsters, the figures), by the one rule, 2026-12-03: least seen is a walk on the spot at 6% of its height, every other move 11% or more, and no two moves nearer than 5%. Every move on every sample and three of the ten at stages 1 and 4. Tuning changes the motion. Mood drives a made creature through walking, sleep, flight and landing. References and their fallback. Anchors in the creature's frame.
- Six samples in `packages/shell/demo/creatures/`: floating hands, a head alone, a cactus on two legs, a footstool on four, a flat-fronted set, one eye with a ring and wings. `demo/pets.html` shows any creature on the turntable with a chip per move, per stage and per look; `?sheet=<name>` shows every move moment by moment.
- Looked at in headless Chrome over five rounds, every sample doing every move, and a made creature in the outline look. The turntable: drag turns it, twenty mounts and disposals leave nothing behind.
- Sculpting one document, from text to meshes: 80 to 190 ms in Chrome on this machine, 100 to 180 ms in Node.

### Left for later

- Point, clap, laugh and sad: one name and one pose each.
- The room's `Roamer` draws every assistant felt. It needs one line to pass a look once the app knows which.
- A solid cannot be cut out of another.
- Not built by this thread: the Take and Save buttons in the world. Making one in Opal is below.
- Draco-packed glTF and KTX2 textures need decoder files served beside the page; they are refused for now.

## As built: making one, in Opal (2026-12-01)

- **Kept**: `creatures/<id>.json` in the definition (`Definition.creatures`, clamped on load, the file named by its id). Ids are 16 of a-z and 2-7 (`CREATURE_ID`, `newCreatureId`), the same on the network, so `own:<id>` means one thing everywhere. An assistant's `species` is any reference (`CREATURE_REF`).
- **Daemon** (`apps/daemon/src/creatures/`): `Creatures` holds drafts (up to 12, in memory) and keeps them. The `creature` tool: list, read, write (a draft, `for: hatchling | me`), voice (sets the tone the owner picked), remove. `make-a-creature` skill. Keep for an assistant writes the creature and the assistant's `species` in one edit; for the owner, `POST /figures` and `PUT /figures/look` on the network. Routes: drafts, keep, drop, a creature from a file (`POST /api/creatures`), open, remove, and `/api/hatchlings/:id/species` taking any reference. Events `creature.draft` and `creature.draft.drop`.
- **Page**: the creature picker (`PetPicker.tsx`) has the three packs as tabs. Yours has Make (what it should be, and to go by: the creature it is now or a 3D file, handed over as notes and four pictures) and From file. Under the grid, the picked creature: File (`.creature.json`, made ones), Model (GLB, every creature), Open or Closed, Remove. The turntable (`stage/CreatureDraft.tsx`) floats at the bottom right with the moves as chips and Keep. Made creatures are handed to the shell as the definition arrives (`species.ts`); the room, the faces and the cursor draw any reference. The cursor's liquid body is fitted from a picture of the creature, so a made one has it with nothing more to write, and has it again when rewritten ([17-conversation.md](17-conversation.md), the cursor).
- **Proven** in Chrome on staging: a Monster picked and walking in the room; a sample from a file worn; File, Model and Open; Make asked the real assistant, which gave three ideas as a choice, wrote the one picked, and it stood on the turntable, played its moves, and was kept as the assistant's body. `apps/daemon/test/creatures.test.ts`.

## As built: figures in the world (2026-12-01)

- **Kept** with the account in the Accounts object: up to 50 documents, clamped on every write, 64 KB each, ids unique across the network. The reference the account wears is kept too (`PUT /figures/look`), so it follows the person to another browser; `egg-world-look` stays the fast path. Routes in `FIGURE_ROUTES` (`@egg/schema/world`); `GET /figures/:id` is open to anyone. Inside Opal the page writes through `egg:call`, which now passes `/figures`.
- **Picker** (`world/me.ts`): Built-in and Yours. Yours lists the account's figures, adds one from a `.creature.json`, and inside Opal has Make: a conversation with Opal in the picker itself (`world/figure-make.ts`), made apart. Its three ideas show there, the person picks or says more in the same field, and what is kept on Opal's turntable is found and worn here, whenever Keep is pressed. The brief names the skill and nothing of Opal's own files. The worn made figure has Open, Save, Model and Remove.
- **Drawn** with `makeCreature`, every body in the outline look, people's (`figure.ts`) and the yards' (`yard.ts`). One the page does not hold is fetched once; its name's stand-in shows until then.
- **A person's card** (`world/person.ts`): Wear or Model for a pack creature; Take, Save and Model for an open made figure; only "Closed" for a closed one. A pack creature has no document, so it saves as a model only.
- Proven in headless Chrome with two accounts against `wrangler dev`; `apps/cloud/test/figures.test.ts`. Make inside Opal was run for real on a private staging against `wrangler dev` (2026-12-02): three ideas in the picker and nothing sculpted, one picked with a change, the figure on the turntable, Keep pressed after the assistant had stopped, and the figure on the network and worn. The assistant used the skill and the `creature` tool and read nothing else.
