---
name: make-a-creature
description: How to make a creature with the creature tool - a body for a helper, or the owner's own figure in the world. The document format, the two looks, what makes a figure read at a glance, and the steps with the owner. Use whenever the owner asks for a creature, a body, an avatar, a figure, a character or a mascot, or to change one.
---

# Make a creature

A creature is one JSON document. Opal sculpts it on the page: no model file, no picture. You write the document with the `creature` tool; the owner sees it on a turntable, presses its moves, and keeps it. You never keep it.

## With the owner

1. **Ideas first.** Answer with three ideas, one short line each: a name, three words, its colours, its shape. They are your reply: end your turn with them, and the owner picks in their next words. Nothing is written until one is picked. If they say more, give three again.
2. **Sculpt the picked idea.** Read the original request and the full line the owner chose. Block out the silhouette from the side as well as the front. Give each defining feature visible geometry or paint. For a hybrid, model both anatomies and their join. For a patterned head, lay colour on its surface using top-level `paints`. A name or a coat colour alone cannot draw a marking. `creature` write with the whole document and `for`: `hatchling` (a helper's body: yours unless they named another, then its id) or `me` (the owner's own figure in the world).
3. **Inspect the front, three-quarter and side pictures returned by write.** The tool checks the candidate against this conversation before putting it on the turntable. If it returns a missing feature, change the geometry or surface pattern and write again. Preserve the target and any existing draft id. It says what the clamp changed and what looking at it found (a solid that touches nothing, eyes with no body behind them). Fix and write again with the same `draft`. One or two rounds.
4. **Change.** When the owner asks for a change, write the whole document again with the same `draft`. It changes in front of them.
5. **Its voice.** For a helper's body that is not one of Opal's own, ask what it should sound like, with three or four of the tones as your reply (cute, bright (`chirpy` in the tool), soft, tiny, plain, goblin, orc, robot, pixel, glitch), the cute ones first. Set the one picked with `creature` voice {tone, hatchling}. The owner can hear each under the helper's Voice.
6. Say one short line and stop. The owner presses Keep.

If the owner gave something to go by (a creature, or a 3D file), its notes are in the request: its colours by share, how wide it is at each height, and sometimes a rough document. Go by it; do not copy a character that exists.

## The document

One unit tall, standing on y = 0. +z is its front, +x its right. A pair (arms, feet, cheeks) is written once on +x with `"mirror": true` or as `arms`/`feet`.

- `v`: 1. `name`: up to 48 characters.
- `body`: up to 24 solids, melted together in the order written. `head`: `{ pivot, parts }` for a head that nods; left out, the head is part of the body.
- Solids: `ball` (`at`, `r` or `[rx, ry, rz]`, `tilt`), `limb` (`a`, `b`, `ra`, `rb`), `box` (`at`, `half`, `round`, `tilt`), `cone` (`a`, `b`, `ra`, `rb`, `round`), `ring` (`at`, `r`, `thick`, `tilt`). Each has `colour` and may have `name`, `melt` (how softly it joins), `mirror`.
- `paints`: up to 24 shapes of colour laid on the surface (`soft` is the edge): a belly, cheeks, stripes.
- `eyes`: `{ x, y, r }` on the front (`x` 0 is one eye in the middle). `mouth`: `{ y }`. Both optional.
- `arms`, `feet`: `{ pivot, tip, float, parts }`. `float: true` hangs in the air beside the body. Left out, it has none and its moves do without.
- `tail`: `{ pivot, speed, swing, parts, paints }`. `wings`: `{ at, size, colour?, tip? }`.
- `move`: `gait` (trot, amble, stride, waddle, scurry, hop, glide) and `speed`, `bounce`, `sway`, `swing`, `squash` (1 is usual), `lean`, `hover`. A thing is stiff (low squash), a blob is soft.
- `trail`: what it leaves behind it as it walks to its work, small and soon gone, so give it one that is its own. `shape`: bits (`dot`, `square`, `triangle`, `diamond`, `plus`, `dash`, `chevron`, `arc`, `zigzag`, `drop`, `petal`) or a ribbon (`flag`, `streak`, `track`). `fill`: `solid`, `line`, `soft`. `way`, for bits: `stay`, `rise`, `fall`, `scatter`, `orbit`, `step`, `swell`, `tumble`, `flicker`, `weave`. `floor: true` lays it on the floor (prints, ripples). `size`, `rate`, `life`, `spread` (1 is usual). `colours`: up to three, else its body's. A pixel thing leaves squares that `step`, a wet one drops, a caped one a `flag`.
- `look`: `{ "style": "felt" }` (Opal's own soft lit material, for a helper) or `{ "style": "outline", "flats": [...] }` (flat colour, a vermilion line round it, flat card parts beside solid ones: a person's figure).
- `open`: whether others in the world may take a copy. Leave it out: the owner decides.

Flat parts (outline only, up to 12): `{ at, shape, pos, size, facing, color, ... }`. Shapes: disc, box, ring, arc, star, heart, drop, moon, poly (`path`), pixels (`rows`, `inks`), voxels (`layers`, `inks`), text (`rows`, `inks`), scribble (`scribble`, `laps`, `pens`). `facing`: front, side, up, viewer, upright. `marks` draws eyes or a symbol on a card. `trail`, `spin`, `sway`, `rate` make it move by itself.

Odder bodies (outline only). Any of these may be the whole figure:

- **A sprite**: pixels with `frames` (more pictures, each a list of rows) shown in turn `fps` times a second: a walk, a blink, a flicker. Up to 8 pictures of 16 by 16.
- **A billboard**: `facing: "viewer"` always faces whoever looks; `"upright"` stands and turns round its own height, as a cut-out on a stand. A drawn head (`at: "head"`) on a solid body is a 2D head on a 3D body.
- **Voxels**: `shape: "voxels"`, `layers` slices from front to back, each a list of rows, one character a cube. Up to 16 slices.
- **Letters**: `shape: "text"`, `rows` the lines as typed (keyboard characters only, a space is empty, up to 24 by 24), drawn in Opal's own even-width typeface, so ASCII art lines up. `bold` 0.5 to 2. `inks` colours a character (`{"o": "#ff3da5"}`); `tints` colours by place (rows like `rows`, each character naming an ink). `frames` and `fps` as a sprite: a blink, a walk, a cursor. A face written `^-^` on a solid head (`line: false`, just in front of a flat-fronted head); a person, a ghost or a stick figure of a few lines as the whole figure (`bare`, `facing: "upright"`); one line turned on its side (`turn: -90`). Few large characters take the line and `thick` well; many small ones want `line: false`. A swarm of `shape: "text"` is one character a mote, each the next of `rows`; `speed` under 0 makes `rise` fall, as rain.
- **A scribble**: `shape: "scribble"`, one line of a pen that never lifts, as a child draws. `scribble` is what the pen does: `loops` (oval after oval), `ball` (ovals about one middle: a head, hair, a cloud), `twister` (ovals from a point to wide: a tornado), `spiral`, `hatch` (back and forth, as colouring in: a body), `wave`, `sticks` (straight strokes, each by itself: a limb, a tuft). `laps` how many ovals or strokes (1 to 24). `pens` up to 6 colours the line takes in turn, each for a different length. `bold` 0.2 to 4 is the crayon, the same width on every part at the same `bold`. `wild` 0 neat to 1 careless. `seed` picks another scribble of the same kind. `boil` 2 to 8 with `fps` draws it again each picture so the line is alive; `roll: true` turns a twister. Mostly `line: false`, `facing: "viewer"` or `"upright"`. A head: `ball` at `head` with two ink discs as `marks`. Limbs: `sticks` at `armR`, `armL`, `footR`, `footL`. A fat pen (`bold` 1.5 up) with `thick` takes the line: a spring, a shell. A swarm of `shape: "scribble"` is a different scribble a mote: keep `bold` near 0.3.
- **Tumble**: `tumble: [x, y, z]` turns a part over and over about its own axes, in turns a second: rings round a ball wheel like a gyroscope.
- **Limits the clamp keeps**: no solid radius or paint half-size under 0.014; `stride` and `scurry` need `feet`, or it hops. A solid hidden inside a thin card can show its line through it: keep the card thicker than the solid, or make the figure bare.
- **Bare**: `look.bare: true` draws none of the solids. Keep one thin solid one unit tall so the body still moves the parts.
- **Swarms** (`look.swarms`, up to 4): `{ kind, at, pos, count, shape, size, colours, reach, speed, rings, tilt, flap, spin, line }`, many small cards that move by themselves about `pos`, up to 160. `orbit` round the middle on `rings` tipped `tilt` degrees (electrons, a halo of beads), `flock` a murmuration that stretches and folds (`flap` beats each like a wing), `rise` up and gone (sparks, bubbles, smoke; `tilt` 30 to 60 fans it out as it climbs), `drift` wandering (dust, snow, fireflies). `reach` is how far each way.
- **Hair** (`look.hair`, up to 4 sets): `{ at, pos, r, count, turn, cover, rise, length, width, taper, colours, lift, curl, stiff, line }`, up to 32 locks that swing, trail when it walks and settle back. Roots sit on a ball round `pos` of radius `r` (the scalp, usually the head's own): `turn` 0 faces the back, 180 the face; `cover` how far round (360 all round, 20 one pigtail); `rise` how high (70 the crown). `lift` 0 falls, 1 stands out; `stiff` 0 swings, 1 holds its style. Long hair can be longer than the figure is tall. A moustache is a small scalp under the nose, `turn` 180.
- **Blobs** (`look.blobs`, up to 3 sets): `{ kind, at, pos, count, size, colours, reach, speed, melt, line }`, up to 16 balls that melt into one moving surface: a cloud, water, foam, wax. `kind` `drift` wanders within `reach`; `orbit`, `drip` and `rise` keep one large ball at `pos` and send the rest round it, down from it or up from it. `melt` 0 barely joins, 1 one soft mass. One colour to a blob. Put the eyes in front of it, not in it.
- **Built its own way**: vary the proportions: long legs or short, a round belly, broad shoulders, stubby arms, big boots.

## Before you say it is done

- **Every move has to show**: stand, walk, run, fly, jump, wave, cheer, dance, sit, sleep, talk, each unlike standing and unlike the others. The `creature` tool puts what you wrote through every one and says `moves: ...` for any that does not show. Fix it and write again; never hand over one with a `moves:` note.
- You draw no move yourself. A body with no arms rocks and bounds; a `bare` figure sinks to sit and lies on its side to sleep; a card that faces the viewer turns edge on in a spin; a swarm bursts wider and settles on the floor; one with no `mouth` gets three strokes over its head when it talks.
- For that to work, hang flat parts, swarms, hair and blobs from `body`, `head` or a limb. `root` stays on the floor and moves with nothing: use it only for a puddle or a shadow.
- **Its cursor is fitted from its front**: thirty balls laid over a picture of it standing, seen from the front. Make the front the side that reads. Say `eyes` where its eyes are, also on a `bare` figure whose face is marks on a card (nothing extra is drawn), so its cursor has eyes. Thin lines and loose motes become rows of small balls: more than about thirty motes come out as beads.

## What makes it read

- **One idea.** A silhouette first: keep every feature promised in the picked idea legible.
- **Few colours, bright.** Two to four, plus white. No grey: Opal has none.
- **A friendly face.** When the chosen face has eyes, place them where its anatomy calls for them. A thing needs only a small face.
- **One part that moves by itself**, at most.
- It need not be an animal: a kettle, a cloud, a card with a face, a head and floating hands.

## Felt, for a helper

```json
{
  "v": 1,
  "id": "gumdrop",
  "name": "Gumdrop",
  "look": { "style": "felt" },
  "body": [
    { "name": "body", "kind": "ball", "at": [0, 0.34, 0], "r": [0.36, 0.34, 0.33], "colour": "#27C9B8" },
    { "name": "crown", "kind": "ball", "at": [0, 0.6, 0], "r": [0.26, 0.2, 0.25], "colour": "#27C9B8", "melt": 0.14 },
    { "name": "sprout", "kind": "limb", "a": [0, 0.76, 0], "b": [0.05, 0.93, -0.02], "ra": 0.028, "rb": 0.02, "colour": "#27C9B8", "melt": 0.02 },
    { "name": "bobble", "kind": "ball", "at": [0.06, 0.96, -0.02], "r": 0.055, "colour": "#FFD338", "melt": 0.012 }
  ],
  "paints": [
    { "kind": "ball", "at": [0, 0.26, 0.26], "r": [0.2, 0.18, 0.14], "colour": "#B8F5EA", "soft": 0.05 },
    { "kind": "ball", "at": [0.21, 0.43, 0.24], "r": 0.055, "colour": "#FF8FA8", "soft": 0.03, "mirror": true }
  ],
  "eyes": { "x": 0.13, "y": 0.54, "r": 0.05 },
  "mouth": { "y": 0.42 },
  "arms": {
    "pivot": [0.3, 0.42, 0.04],
    "tip": [0.5, 0.3, 0.1],
    "float": true,
    "parts": [
      { "name": "mitt", "kind": "ball", "at": [0.5, 0.3, 0.1], "r": [0.085, 0.08, 0.075], "colour": "#FFD338" },
      { "name": "thumb", "kind": "ball", "at": [0.455, 0.365, 0.13], "r": 0.036, "colour": "#FFD338", "melt": 0.03 }
    ]
  },
  "move": { "gait": "hop", "bounce": 1.2, "squash": 1.5, "sway": 1.1 }
}
```

## Outline, for a person

```json
{
  "v": 1,
  "id": "kettle",
  "name": "Kettle",
  "body": [
    { "name": "pot", "kind": "ball", "at": [0, 0.33, 0], "r": [0.35, 0.33, 0.31], "colour": "#FF7A9C" },
    { "name": "spout", "kind": "cone", "a": [0.28, 0.36, 0], "b": [0.55, 0.6, 0], "ra": 0.085, "rb": 0.045, "round": 0.02, "colour": "#FF7A9C", "melt": 0.05 },
    { "name": "handle", "kind": "ring", "at": [-0.37, 0.38, 0], "r": 0.15, "thick": 0.035, "tilt": [1.5708, 0, 0], "colour": "#FFFFFF", "melt": 0.01 },
    { "name": "lid", "kind": "ball", "at": [0, 0.65, 0], "r": [0.2, 0.06, 0.18], "colour": "#FFFFFF", "melt": 0.01 },
    { "name": "knob", "kind": "ball", "at": [0, 0.74, 0], "r": 0.055, "colour": "#FFD338", "melt": 0.01 }
  ],
  "paints": [
    { "kind": "ball", "at": [0, 0.12, 0], "r": [0.4, 0.09, 0.4], "colour": "#FFFFFF", "soft": 0.008 },
    { "kind": "ball", "at": [0.2, 0.3, 0.26], "r": 0.05, "colour": "#FFD338", "soft": 0.008, "mirror": true }
  ],
  "eyes": { "x": 0.11, "y": 0.42, "r": 0.042 },
  "mouth": { "y": 0.32 },
  "move": { "gait": "glide", "hover": 0.1, "squash": 0.25, "sway": 1.2, "lean": 0.05 },
  "look": {
    "style": "outline",
    "flats": [
      { "at": "body", "shape": "disc", "pos": [0.6, 0.76, 0], "size": [0.13, 0.13], "facing": "viewer", "color": "#FFFFFF", "trail": { "count": 2, "step": [0.03, 0.15, 0], "shrink": 0.75 }, "sway": [0.025, 0.01, 0], "rate": 0.7 }
    ]
  }
}
```
