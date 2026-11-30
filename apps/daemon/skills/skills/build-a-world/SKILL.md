---
name: build-a-world
description: How to build a world of the owner's own with the world tool - a 3D space people walk around in together. The scene format, screens, rules, and what makes a space good to be in. Use whenever the owner asks for a place, a room, a level or a world, or to change one.
---

# Build a world

A world is a bounded 3D space at an address. People enter it together, walk, talk to whoever is near, share and play. The owner wants one when they ask for a place: a gallery, a meeting room, a showroom, a stage, an obstacle course, a board, a garden. It is not a page of the app, and not a website (that is the design-a-website skill).

Everything a model makes for a world, you make, by writing its scene: a floor plan, a screen's page, a rule, a whole level are all the same document, edited. A picture comes from the `picture` tool. A game for several people is a published website people are in together (design-a-website, `together: true`), which they share inside the world; a level with zones, platforms and rules is built here.

Make or change a world only when the owner asked.

## The loop

1. `world` `{action:"list"}`: the owner's worlds. Build in the one they mean. `make` `{name, kind, size, about?}` only for a new one.
2. `world` `{action:"read", world}`: the scene as JSON, one thing per line, its version, and the world's edges. It is also saved in `.make/worlds/<world>.<scene>.json` in your folder.
3. Change the document. Edit that file, then `world` `{action:"write", world, file:".make/worlds/<world>.<scene>.json"}`. A small scene can go as `document` instead.
4. Read the answer. It lists what was kept and every problem, by its place (`rules[2].do`, `screens[0].html`). Fix them and write again until there are none.
5. Say the address to the owner in one sentence.

- A write is the whole scene. What you leave out is gone. Always start from what you read.
- Write early and often: floor, then walls, then the rest. The owner may be standing in it and sees each write.
- "It changed since you read it": the owner built something meanwhile. Read again, make your change on the new document, write.
- Nothing is refused for being out of range: numbers are brought into range, long lists cut, unknown fields dropped. Only a rule with an unknown `when` or `do` stops a write.
- A world has up to 16 scenes. Writing with a new `scene` id makes one. `set` changes the name, the line about it, `public`, and `start` (the scene a visit starts in). A world is private until the owner asks for it to be found.

## Space and units

- Positions are `[x, y, z]` in units. y is up. **A block is 5 units. A person is 3 wide and 9 high.**
- `at` is the **middle** of a thing, never its corner. A floor slab 5 thick whose top is the ground has `at` y = -2.5. A wall 15 high standing on the ground has `at` y = 7.5.
- A world's width, length and height are units. Its middle is x 0, z 0 and the ground is y 0: a world W by L by H runs x from -W/2 to W/2, z from -L/2 to L/2, y from 0 to H. `read` says the edges. Keep everything inside: a body cannot leave them.
- `turn` is `[x, y, z]` in radians, applied in that order. With no turn, a screen, a panel and words face +z. `[0, 1.5708, 0]` faces +x, `[0, 3.1416, 0]` faces -z, `[0, -1.5708, 0]` faces -x. A body with `turn` 0 looks toward -z.
- Colours are `#rrggbb`. Ids are lower-case letters, digits, `-` and `_`, up to 48, and no two things in a scene share one. Give every thing an id that says what it is (`north-wall`, `lift`): rules name things by id.

Sizes are wide by long by high, in units.

| Kind | small | medium | large | Pick it for |
|---|---|---|---|---|
| `room` | 40 by 30 by 20 | 60 by 40 by 30 | 100 by 60 by 40 | One space with walls: a gallery, a meeting room, a stage, a shop |
| `board` | 40 by 40 by 10 | 60 by 60 by 15 | 100 by 100 by 20 | A table-top game or a map, seen from above. Low: nothing tall fits |
| `field` | 120 by 120 by 30 | 200 by 200 by 40 | 320 by 320 by 60 | Somewhere to roam: a garden, a village, a course, a race |

A small room is only 8 by 6 blocks and 4 high: one sitting room, crossed in two seconds. It holds a few people, one screen and one thing to do. Pick medium for a hall with a stage or several corners, large for a level with rooms in it. A walk across a small field takes six seconds, across a large one fifteen. When unsure, one size up: empty floor is better than a crowd.

A new world has one scene, `main`, with a floor block `floor` across the whole world, its top at y 0, and one body `player-1` in the middle. A field has a day sky; a board is seen from above.

## The scene

One JSON object. Leave a field out and it takes its default.

| List | A thing in it | Fields (default) | Most |
|---|---|---|---|
| `blocks` | A solid box, never turned: floor, wall, step | `id`, `at`, `size` ([5,5,5]), `material`, `hidden` (false) | 4096 |
| `shapes` | A shape anywhere, any turn | `id`, `shape` (box): box, sphere, capsule, cylinder, cone, plane, panel; `at`, `turn`, `size` ([1,1,1]: the box it fills), `material`, `solid` (true; false for plane and panel), `carries` (false), `facing`, `hidden` | 512 |
| `screens` | A flat surface showing a page | `id`, `at`, `turn`, `size` ([4, 2.25, 0.2]: width, height, depth), `html`, `state` ({}), `facing` | 64 |
| `texts` | Words standing in the air or on a wall | `id`, `value` (160 characters), `at`, `turn`, `size` (1; 0.2 to 8: a line is about 4.5 wide and 1.2 high at 1), `color`, `facing` | 256 |
| `spawns` | A body to step into | `id`, `label`, `at` (y 4.5 stands on the ground), `turn` (one number), `scale` (5), `color`, `jump` (false), `view`: third, first, top | 8 |
| `zones` | An unseen box that notices who walks in and out | `id`, `label`, `at`, `size` | 128 |
| `effects` | Sparkles or a trail on a thing | `id`, `effect`: sparkles, trail; `target` (a thing's id), `color`, `on` (true) | 256 |
| `rules` | When something happens, do something | below | 256 |

- `settings`: `gravity` (9.8), `sky`: blank, day, sunset, night; `light`: even, dim; `view`: third, first, top; `startOnReady` (true: the scene starts when everyone in a body is ready).
- `material`: `{"color":"#ffffff","texture":"floor","glow":0}`. Textures: none, grass, wood, wall, floor, stone, glass, metal, fabric. `glow` is 0 to 8: 0.5 to 2 makes a thing a light.
- `facing`: fixed (as turned), billboard (always faces whoever looks), upright (faces them but stays upright).
- Sizes are 0.1 to 1024 a side. A whole scene is at most 2 MB.
- A visitor walks and flies without a body. Stepping into a body, they run and jump on blocks and solid shapes. Set `"jump": true` wherever there is a step: a jump clears one block (5 high), not two.
- A shape with `carries: true` is stood on and never bumped into, and takes whoever stands on it along when a rule moves it. A box shape turned a little about x or z is a ramp.
- Not there: sounds, loaded 3D models, scripts, loose things people push. A tree is a cylinder and a sphere; a table is a box on four cylinders; a lamp is a cylinder with a glowing ball.

## Screens

A screen's `html` is a page of HTML and CSS drawn on its surface.

- No script, no iframe, no `<link>`, nothing loaded from the web: they are taken out. Put CSS in a `<style>` tag. Use single quotes in attributes so the JSON stays readable. At most 60,000 characters.
- It is drawn about 1024 pixels wide, as tall as the screen's `size` makes it: `[16, 9, 0.4]` is 16 by 9, so 1024 by 576. A screen is read from across a room: titles 96 px and up, nothing under 36 px, a few words.
- `{{state.score}}` is filled from the screen's `state`. `{{#if state.open}}…{{/if}}` shows its inside when the value is true. `{{#eq state.mode "win"}}…{{/eq}}` shows it when the value equals. A `set_screen_state` rule changes the state for everyone.
- A picture: call `picture`, then write `<img src='picture:<the id it returned>'>` (or `url(picture:<id>)` in CSS). `write` puts the picture into the page, made smaller until the page fits. Read back, it shows as `picture:kept-…`: leave that as it is. One or two pictures a screen. A picture on a wall is a screen whose page is only the picture, with `size` in the picture's shape: `<img src='picture:file_ab12' style='width:100%;height:100%;object-fit:cover'>`.

## Rules

`{"id", "when", "do", "from", "to", ...}`. `from` is what it happens to; `to` is what is acted on.

| `when` | Fires | Reads |
|---|---|---|
| `scene_start` | Once, when the scene starts | |
| `all_ready` | Once, when everyone in a body is ready | |
| `timer` | Once, `afterMs` after the scene starts | `afterMs` (0 to 600000) |
| `zone_enter`, `zone_exit` | Each time someone walks in or out | `from`: a zone's id (left out: any zone) |
| `key_press` | Each time someone in a body presses the key | `key`: `"e"`, `"space"` (left out: any key) |

| `do` | Does | Reads | Example |
|---|---|---|---|
| `push` | Shoves someone | `force` | `{"when":"zone_enter","from":"fan","do":"push","force":[0,60,0]}` |
| `teleport` | Moves someone there at once | `at` | `{"when":"zone_enter","from":"pit","do":"teleport","at":[0,4.5,10]}` |
| `move_platform` | Moves a shape by `delta` over `ms` | `to`: a shape; `delta`, `ms` (3000), `loop`: once, pingpong (there and back for ever), loop | `{"when":"scene_start","do":"move_platform","to":"lift","delta":[0,10,0],"ms":4000,"loop":"pingpong"}` |
| `switch_scene` | Takes everyone to another scene | `to`: a scene's id | `{"when":"zone_enter","from":"exit","do":"switch_scene","to":"level-2"}` |
| `set_material` | Changes colour, texture or glow | `to`; `material` (only what changes) | `{"when":"key_press","key":"e","do":"set_material","to":"lamp","material":{"glow":2}}` |
| `set_visible` | Shows or hides; a hidden thing is air | `to`; `visible` | `{"when":"timer","afterMs":10000,"do":"set_visible","to":"bridge","visible":true}` |
| `toggle_effect` | Turns an effect on or off | `to`: an effect; `on` (left out: flips) | `{"when":"zone_enter","from":"goal","do":"toggle_effect","to":"confetti","on":true}` |
| `set_text` | Changes words | `to`: words; `text` | `{"when":"all_ready","do":"set_text","to":"sign","text":"Go"}` |
| `set_screen_state` | Sets one value of a screen's state | `to`: a screen; `path` (`"score"`, `"round.name"`), `value` | `{"when":"zone_enter","from":"stage","do":"set_screen_state","to":"board","path":"on","value":true}` |
| `start_scene` | Starts the scene when `startOnReady` is false | | `{"when":"key_press","key":"space","do":"start_scene"}` |

## A good space

1. **Decide what it is for** and what a person does in the first ten seconds. One idea a world.
2. **Scale against a person**, 3 wide and 9 high, and against the world: read its edges first. A door is 2 blocks wide (10) and 12 high. Walls are 15 high in a small room, up to 30 in a large one, never above the world's height. A path is 3 blocks wide (15) where there is room, never under 2. A seat is 2.5 high, a table 4. A step is 1 block high (5) and at least 1 deep. A screen to read from across a small room is 16 by 9.
3. **Floors before walls.** Lay the ground, write, then enclose, write, then furnish. In a room the walls stand just inside the world's edges, thin (1 unit), so the floor stays free. Keep the middle open: things go along the walls.
4. **Somewhere to stand on arriving.** Bodies on open floor, a block clear all round, a block or two apart, facing the main thing, outside every zone.
5. **Landmarks.** One tall or glowing thing seen from where people arrive says where to go. In a field, a few, at different distances, with paths between.
6. **Light and colour.** White and luminous, with two or three vibrant accents (`#ff4fa8`, `#2dd8ff`, `#ffd84d`, `#7ce85b`, `#ff9548`). Never grey, never muddy, never dark unless the owner asks. Floors and walls `#ffffff`, `#f4fbff`, `#e3f0ff`. Accents on what matters, with a little glow.
7. **Few, large pieces.** A floor is one block, a wall is one block: `size` can be anything. Never rows of 5-unit cubes. Stay far under the limits.
8. **Say little.** A few words on a wall, a short page on a screen. No instructions.

## An example

A small `room` world, 40 by 30 by 20: x -20 to 20, z -15 to 15. A porch to arrive on, a doorway into the room, a raised platform with a step, a lift beside it, a screen that knows when someone is up there.

```json
{
"settings": {"gravity": 9.8, "sky": "blank", "light": "even", "view": "third", "startOnReady": true},
"blocks": [
{"id": "floor", "at": [0, -2.5, 0], "size": [40, 5, 30], "material": {"color": "#ffffff", "texture": "floor", "glow": 0}},
{"id": "north-wall", "at": [0, 7.5, -14.5], "size": [40, 15, 1], "material": {"color": "#f4fbff", "texture": "wall", "glow": 0}},
{"id": "west-wall", "at": [-19.5, 7.5, -3], "size": [1, 15, 22], "material": {"color": "#f4fbff", "texture": "wall", "glow": 0}},
{"id": "east-wall", "at": [19.5, 7.5, -3], "size": [1, 15, 22], "material": {"color": "#f4fbff", "texture": "wall", "glow": 0}},
{"id": "south-wall-left", "at": [-12.5, 7.5, 7.5], "size": [15, 15, 1], "material": {"color": "#f4fbff", "texture": "wall", "glow": 0}},
{"id": "south-wall-right", "at": [12.5, 7.5, 7.5], "size": [15, 15, 1], "material": {"color": "#f4fbff", "texture": "wall", "glow": 0}},
{"id": "door-top", "at": [0, 13.5, 7.5], "size": [10, 3, 1], "material": {"color": "#ff4fa8", "texture": "none", "glow": 0.6}},
{"id": "platform", "at": [-14, 5, -10], "size": [10, 10, 8], "material": {"color": "#e3f0ff", "texture": "wood", "glow": 0}},
{"id": "platform-step", "at": [-6.5, 2.5, -10], "size": [5, 5, 8], "material": {"color": "#2dd8ff", "texture": "none", "glow": 0.4}}
],
"shapes": [
{"id": "lift", "shape": "box", "at": [-16.5, -0.4, -3.5], "size": [5, 1, 5], "material": {"color": "#ffd84d", "texture": "none", "glow": 1}, "solid": true, "carries": true}
],
"screens": [
{"id": "board", "at": [7.5, 8.5, -13.8], "size": [16, 9, 0.4], "state": {"title": "Tonight", "up": false},
 "html": "<style>html,body{height:100%;margin:0}body{display:flex;flex-direction:column;align-items:center;justify-content:center;background:#ffffff;color:#1b1f3b;font:600 44px system-ui}h1{margin:0;font-size:128px;color:#ff4fa8}</style><h1>{{state.title}}</h1>{{#if state.up}}<p>Someone is up there</p>{{/if}}{{#eq state.up false}}<p>Climb up</p>{{/eq}}"}
],
"texts": [
{"id": "welcome", "value": "Welcome", "at": [18.9, 11, -3], "turn": [0, -1.5708, 0], "size": 2, "color": "#ff4fa8"}
],
"spawns": [
{"id": "player-1", "label": "Player 1", "at": [-4, 4.5, 11.5], "turn": 0, "color": "#ff9548", "jump": true},
{"id": "player-2", "label": "Player 2", "at": [4, 4.5, 11.5], "turn": 0, "color": "#2dd8ff", "jump": true}
],
"zones": [
{"id": "up-there", "label": "Up there", "at": [-14, 15, -10], "size": [10, 10, 8]}
],
"effects": [],
"rules": [
{"id": "lift-runs", "when": "scene_start", "do": "move_platform", "to": "lift", "delta": [0, 10, 0], "ms": 4000, "loop": "pingpong"},
{"id": "someone-up", "when": "zone_enter", "from": "up-there", "do": "set_screen_state", "to": "board", "path": "up", "value": true},
{"id": "no-one-up", "when": "zone_exit", "from": "up-there", "do": "set_screen_state", "to": "board", "path": "up", "value": false}
]
}
```

Reading it: the walls are 15 high, so their middle is y 7.5, and 1 thick, just inside the edges. The room runs from the north wall to the south wall at z 7.5; the porch is the floor beyond it, where the bodies stand looking through the doorway. The doorway is the 10-wide gap between the two south pieces, 12 high under `door-top`. The platform's top is y 10: one jump onto the step (top y 5), one more onto the platform. The lift's top starts just above the floor and rises to the platform. The zone is the space above the platform, where a body's middle is when it stands there. The screen hangs on the inside of the north wall, facing +z into the room, with no turn. The words are on the east wall and face -x.
