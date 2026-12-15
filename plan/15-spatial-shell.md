# 15 Spatial shell

What this file decides: the room the whole app lives in, and how it moves. Serves E14 in [00-brief.md](00-brief.md). What goes inside panels is in [04-ui-library.md](04-ui-library.md). Versions and sources for the technology named here are in [16-technology-choices.md](16-technology-choices.md).

## The feel

- A curated studio. White, lit by a slow field of soft colour, with a floor that shows only shadows. No photographic environment. No grey.
- Things have presence. Panels and objects float just above the floor and cast soft shadows on it.
- Icons are objects, three dimensional and soft.
- Navigation is movement. Going into something moves you into it. Coming back pulls you out.
- Subtle particles hang in the air, so that even in a nearly white room you feel depth and motion.
- Panels have depth and soft light against a plain studio background.

## How real UI lives inside the 3D scene

Opal's content is editable text, fields and tables (E5). It must stay real DOM, for text selection, input methods and accessibility. It must also be a true object in the room, with real shadows and depth.

**Primary path: HTML-in-Canvas.** Chrome made this stable in version 157 (October 2026). A live DOM element is drawn into a texture on a 3D surface and stays real DOM: selection, copy and paste, the accessibility tree, find-in-page and autofill all keep working.

- Each panel is a DOM element inside the canvas (`<canvas content="drawable">`, each panel marked `drawable`), drawn onto a mesh.
- Because the panel is a real mesh, it casts real shadows and can sit behind or in front of other objects.
- One canvas. No stacked layers, no stand-in meshes.
- The shell draws the element into the texture itself: `drawElementImageToTexture` on WebGPU, `texElementSubImage2D` on WebGL2. It does not use three.js `HTMLTexture`. In release 187 that class still calls the origin-trial names, sizes the texture in CSS pixels (blurred on a 2x screen), and keeps one paint handler per canvas.

Three obligations come with it:
- **Tell the browser where each panel is.** Whenever a panel moves, call `updateElementGeometry` with its transform. Otherwise clicks land where the panel used to be. The shell sends the full camera matrix while a panel moves or stands at an angle, and a plain translate at rest.
- **Size for sharpness.** Size the canvas to the device pixel content box, and each texture to the element's device pixels.
- **Redraw on paint.** One `paint` listener on the canvas redraws the elements that changed (a caret, a typed letter).

**Sharp at rest.** When movement ends, the focused panel faces the camera with one texture pixel per screen pixel, its edges on whole device pixels. Its text is then as sharp as a flat page. Perspective applies only during movement and to panels out of focus. A plane square to the camera is 1:1 at any distance once scaled for that distance, so focus, peek and stage are all sharp.

**Fallback path: CSS 3D.** For browsers without HTML-in-Canvas (Safari and Firefox today): DOM panels in a layer over the one canvas, moved by the same camera matrix as a CSS `matrix3d`, each panel with an unseen stand-in mesh to cast its shadow. Same camera, same motion, less depth: a panel is always in front of the scene, and particles never pass in front of it. There is no second canvas in front. Here the frosting is a real backdrop blur.

**Flat path.** No 3D at all: the same panels placed by CSS, with cross-fades. Tests and weak machines depend on it. It never loads three.js.

All three sit behind the same shell API, below. The primary path requires a Chromium-based browser at version 157 or later, and so does the desktop wrapper. A path that cannot draw at runtime steps down by itself: canvas, then CSS 3D, then flat.

## Space model

Depth follows the navigation tree in [03-pages-and-views.md](03-pages-and-views.md).

| Level | What you see |
|---|---|
| Room | Home. The assistants at home, in their pen, on their bean bags and at their board ([22-room-life.md](22-room-life.md)), and a small tile per module with what wants the user now and its quick actions ([03-pages-and-views.md](03-pages-and-views.md)). No module stands in the room: the rail is the way to them |
| Module | Its pages as panels arranged around you |
| Page | One panel in focus, siblings dimmed at the sides |
| Record | A panel that lifts out in front of its page |

The stage canvas ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)) is a surface in the same room. Cards are slabs standing over it. Panning and zooming the canvas are camera moves.

Each level is a place the camera rests. A module's place is at its object on the floor. A page is one step deeper, and sibling pages sit side by side, so going back to one returns to the same spot. A record keeps the page's place. Panels are laid out relative to that place, by slot:

| Slot | Where |
|---|---|
| `focus` | Square to the camera, centred, 1:1. At room level it sits at the bottom, clear of the objects |
| `left`, `right` | Either side of the focus panel, turned inward, dimmed and blurred (14 px) |
| `far-left`, `far-right` | Past the side panel, one step further along the row, unseen. Where a side panel leaves to and a new one comes in from |
| `peek` | In front of the focus panel, 1:1. The focus panel steps back, dims and blurs (6 px) |
| `beside` | Square to the camera at the right of the focus panel, 1:1. The focus panel moves over to make room. The stage uses it |
| `stage` | Behind the focus plane, wide, 1:1 |
| `hidden` | Folded into the object it came from |

Opal’s orb is in front from first launch. The studio is bare until a helper joins, then it holds the helpers and their furniture ([22-room-life.md](22-room-life.md)).

## Motion grammar

| Action | Movement | Duration |
|---|---|---|
| Enter | Camera moves forward into the object, which opens into its panels | 450 to 650 ms |
| Back | Camera pulls out, panels fold back into the object | 350 to 500 ms |
| Sibling | Camera slides sideways, and the row of pages moves along by one | 300 to 400 ms |
| Search jump | A short push with a cut | 200 to 250 ms |
| Peek a record | The panel lifts toward you, the camera stays | 200 ms |

- Ease out. No bounce, no overshoot.
- Interruptible. A new navigation retargets the camera in mid-flight.
- Motion never blocks input. You can click or type at the destination as soon as it is visible.
- With the system's reduced motion setting: the same room, but the camera cuts, panels cross-fade and particles stand still. It does not switch to the flat path.
- As built: enter 600 ms into a module and 480 into a page, back 420, sibling 350, search jump 230, peek 200.
- **The row is one thing** (owner, 2026-12-04: it must move like a cover flow). A page keeps its panel for as long as it is in the row. Going to the page at a side, that panel turns to face you, the one in front turns to the side, the one beyond fades out past it and a new one fades in past the other side. A jump further along carries everything off the same way. Nothing is taken away and made again, and nothing comes up from where panels fold to: that is for Enter only. In the app, `views/page-row.ts` keeps the row; in the shell, `engine/fresh.ts` says where a new panel starts.
- **A record at the side slides out from the right**, a little further right and unseen at first. The camera stays: the record keeps the page's place. Another record opened while one is there is the same sheet with new content, and does not move. The pages at the sides fade out past their sides, and come back from there.
- Changes inside a panel (a view switching from table to board) use the browser's View Transitions. Camera moves do not. A block's own switch (a tab, a fold, a folder) is a React `<ViewTransition>` updated in `startTransition`, never a hand call to `document.startViewTransition`: React captures the new state only once it is drawn, so a slow frame in the app keeps the old content a moment longer and never shows a blank. A change that comes through the store (a new definition) calls it once, committing with `flushSync` inside the update. A block's transition name starts with its surface's own id: block ids repeat across surfaces (every page has a `root`), and one name twice aborts the whole transition.

## Light, shadow, material

The owner's direction, 2026-11-24: no grey, and no cheap effects. Vibrant, white, with real design shaders. Every screen is looked at in a browser before it is called done.

- **The room is light, not a box.** Behind everything is a slow field of light drawn by a shader (`apps/web/src/views/Backdrop.tsx`, Paper Shaders' mesh gradient): white by day, with pastel colour pooling where the light falls off, and a fine paper grain over it. Grain follows the moving colour transitions, with a little more texture at night. Its colours come from the workspace's accent. Reduced motion holds it still (E14).
- **Grain on the blur.** When Opal or a dialog comes forward, fine paper grain fades in over soft patches of the existing blur. The room or page behind it keeps its shapes and colours (E14).
- **The 3D canvas is clear.** The scene has no background and no floor of its own, so the light field is the room. One soft key light from above and in front, plus a fill that carries a little of the accent. A narrow field of view (about 35 degrees) gives the calm of a product shot.
- **Shadows are colour, never grey.** The floor is a shadow catcher: it draws only where a shadow falls. A shadow runs from a warm hue to a cool one around the accent, like light through glass, and it is wide and soft. Contact shadows are the same colour. A colourless accent gives colourless shadows.
- **Height is read from the shadow.** Higher means further offset. The focused panel floats highest.
- **Time Mode** follows the sun at the browser’s location. Dawn gradually brings brighter blue fill into the dark studio. Sunrise switches to light, and the blue fades through morning. As the sun descends, the room, surfaces and key light warm to peach before sunset switches to dark. The warmth fades into night. Without location, the device clock approximates sunrise at six and sunset at eighteen. Time Mode is the default; an info icon beside the modes says what it does. Auto follows the device’s colour preference (E14, E16).
- **Night is colour too.** In the dark theme the field is deep ink in the accent's hue with slow glows, surfaces are tinted the same way, and shadows are the deepest part of that colour. Night lowers the key, fill and reflections. Cyan and pink lamps stand beside the play floor and violet lights the bean bags. Each has a small halo and a pool on the floor. Helpers pick up its colour as they pass, including drawn figures and swarms (E14).

Panels are shader-driven surfaces (`packages/shell/src/scene/slabMaterial.ts`), on the HTML-in-Canvas path:
- **Clean.** A panel is a white sheet with a 28 px corner and no outline. Its shade is a trace of the accent, kept low so content reads as on paper.
- **A glass edge.** Toward the light the rim is a white highlight. Away from it the edge splits the light into a thin run of spectrum that drifts as the view moves. It is quieter at night.
- **The pointer is a light.** A pool of white follows it across the panel.
- **Not rigid.** While a panel travels it bows away from its motion, its edges trail and a ripple runs through it. The amount follows its speed.
- **Flat at rest.** Motion energy returns to exactly zero, so the sheet is exactly flat, the content is 1:1 with the screen, and clicks land where they should. Reduced motion turns the flex off.

Objects are physical materials lit by a soft studio environment, so gloss has something real to reflect. The workspace's shell is pearl: a clear coat over a thin film, white where the light lands, colour in the reflection that moves as you move. A module's tile is lacquer over its own colour: a squircle (a superellipse outline, its rim a second superellipse swept round it), one smooth surface with no flat bevel. What the assistants live among is plain and matte, a studio's things and not a nursery's: carpet tiles flush with the floor in tints of the accent, bean bags of brushed cloth, a square pad and box steps of felt, one colour each ([22-room-life.md](22-room-life.md)). Modules take eight vibrant colours in turn (blue, orange, green, pink, violet, amber, teal, red) unless `color` is set in `egg.json`. The module's icon on its card is a small squircle in the same colour; tapping it opens its look: colour and icon, set by hand. No right click.

The line you talk into is glass. The assistant's cursor rests beside it ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)).

On the CSS 3D and flat paths there is no panel shader. The light field is the same, and CSS does the nearest thing for a panel: a soft coloured shadow and a pool of light under the pointer.

Inside a panel, the tokens follow the same rule ([04-ui-library.md](04-ui-library.md)): surfaces are white, what was a grey tint is a tint of the accent, and shadows are colour.

A panel opened over another (a record over its page) is the only one that can be touched: the one underneath takes no clicks, and clicking outside the top one closes it. On the HTML-in-Canvas path this is required, not polish: without it the panel underneath receives the clicks and nothing on the top one works.

A panel at the side takes no clicks either. Its drawn edge runs under the focus panel, and on the HTML-in-Canvas path it took the clicks meant for the first 60 px of the focus panel (found 2026-11-25). A click on a side panel reaches the room, and the app goes to that page by where the click landed.

A pinch never zooms the browser page. On the canvas it zooms the canvas; anywhere else it does nothing.

## Particles

- Tiny motes in the workspace's accent colour, spread through the depth of the room, simulated on the GPU with compute shaders. A simple instanced version, placed in the vertex shader, covers the renderer's WebGL2 fallback.
- Nearly still at rest, with a slow drift.
- They respond to camera velocity. During travel their parallax is what tells you that you moved.
- Density drops in front of the focused panel. They never sit over content you are reading.
- Work bits: what comes off an assistant's pen at the board and its console and pad at its TV (`plan/22-room-life.md`). One object for the whole room, 256 bits at most, shared out when several work at once. Unlit, in the assistant's own colour, the accent and the accent's opposite, at full colour: deep enough for the white room, lighter at night, never grey. Nobody at work: nothing drawn and no frames asked for. Room level only, folded away on travel. Reduced motion: none.
- Traces: what an assistant leaves behind it on its way to its board, a table, its TV or a booth (`plan/22-room-life.md`, Traces). Small and gone in about a second. One instanced sprite for the bits, 1024 at most, and one mesh for the ribbons, 30 strips at most. Unlit, in the creature's own colours at full colour, as work bits are. Nobody on their way and nothing left to fade: nothing drawn and no frames asked for. Room level only, folded away on travel. Reduced motion: none.

## 3D icons

- Governed like everything else. An assistant picks an icon by name from a fixed set. It never generates one.
- The workspace and the common module objects are modelled 3D files prepared ahead of time. A free, public-domain 3D icon set is the starting point.
- Everything else comes from one standard icon set, Fluent UI System Icons, turned into soft solids at runtime, so the long tail stays consistent. As built, the filled form of the icon is extruded with a rounded edge and raised on the module's squircle tile. The same set, in its regular form, draws every 2D icon in the interface, with the filled form for a state that is on.
- Icon names are Opal's own and are stored in workspaces, so they do not change when the drawings do. Where the set has no drawing for a name, the name takes the nearest in meaning: it has no workspace, bird, hammer, school, baby or closed hand.
- Until the modelled files exist, the workspace is built from three.js geometry: it gains a band per stage and lifts off the floor.
- Icons are not generated by AI on demand. It costs too much per icon and the results do not match each other.
- The form of the workspace and the assistants changes with their growth stage ([10-maturity-and-growth.md](10-maturity-and-growth.md)).

## Assistants

- An assistant is a small cartoon creature of one of ten species: chick, duckling, penguin, owl, bluebird, puppy, kitten, bunny, hamster, fox. More are added by writing one more form.
- The owner chooses its species in a panel that floats over the page, so nothing below moves, holding a dense grid of small pictures of the creatures themselves, all in view, one click to pick, the one rested on shown large; past two dozen species a Find field filters it; each picture is drawn from the same forms as the room the first time it is shown (`creaturePortrait`): for any helper, by its picture at the top of its own sheet. Opal has no body to choose: its picture everywhere is a small orb. The choice is kept in the assistant's file (`species`). Until one is chosen it is a figure ([37-creatures.md](37-creatures.md), Packs): the one the workspace's name and the assistant's id give, so it is always the same creature and workspaces differ.
- Each species is sculpted in code, not assembled from balls: soft solids melted into one surface, colour painted on, meshed once and shared (`packages/shell/src/scene/objects/pets`). Joins are kept tight so small parts read as forms, not bumps. The body is matte felt with a sheen in its own colour, no clear coat, so it never reads as plastic. Wet glossy eyes.
- Helpers stand, walk and hover as they grow. Older stage IDs still drive the same movement timing (E14).
- It is alive: it breathes, blinks, glances about, tilts its head, fidgets and wags, walks on its own legs in its own gait ([22-room-life.md](22-room-life.md)), and sinks into itself asleep with its eyes shut. Pointed at, its eyes close into a smile and its mouth opens. Reduced motion holds it still.
- Every species at every stage: `pnpm --filter @egg/shell demo`, then `/pets.html`.

## Moments

- **First launch.** An empty white studio with Opal’s orb in front (E2).
- **First helpers (E7, E14, E16).** Once per workspace in this browser, the first bus plays over the current view, including chat, after the window is visible, Opal has finished speaking, the renderer has prepared the bus and its stock cast, and the owner has released any stroke or drag on Canvas. The current view stays on screen while the ride is prepared. Navigation cannot cut the first close-up short. The studio builds the bus offscreen and starts sculpting the stock figures on a worker when the empty room opens. It prepares their rigged bodies, materials and fading passes before departure. Opal returns to the line and the greeting fades. The bus drives in from beyond the left edge of the angled close-up and holds there until the first helper reaches the floor. Then the camera pulls back and the furniture rises as the riders file off. If fewer than five helpers board at the start, visiting figures fill the group to five. They take turns stepping off, peel left and right, and fade at the edges of the shot. They exist only in this scene. Opal stays at the line until the bus leaves. The previous view stays mounted and returns when the ride finishes. The browser remembers an unfinished ride across reloads using the workspace database’s ID. A reset that makes a new database can reuse the workspace name and still gets its own first ride. A workspace already populated on first opening skips the close-up.
- **Bus arrival.** A new assistant arrives in the room ([06-hatchlings-and-bus.md](06-hatchlings-and-bus.md)). A bus drives in from the left along the very back of the room, far behind the back row, and stops with its nose just left of where the first board is seen: no board ever hides it, and it shows over the bean bags and the TVs. It is a plain city shuttle in the room's materials: boxy with soft corners, a white body, large windows, one band in the workspace's accent above them where it shows over whatever stands in front, a roof that holds the sky's blue, tyres in deep ink that turn with the floor covered, and one small settle as it brakes. No face, no bounce, nothing grey. It stands outside the room's haze, so it stays clear that far back. At its windows sit five figures from Opal's list ([37-creatures.md](37-creatures.md)), different ones each visit, following from the visit's key; they stay aboard. The newcomer is one of the riders, seen through the glass in its own body. The door slides open, it steps down at full size and walks straight to what it has to do ([22-room-life.md](22-room-life.md)); the door shuts and the bus drives off to the right. No workspace, no hatching, no burst of light. About six seconds for one: 2.2 in, 0.4 for the door, 0.7 for the step, a short hold, 0.4 to shut, 2 away. **However many come together, it is one bus.** They wait in its aisle and step off one after another, 0.8 seconds apart, each walking off as soon as it is down, and the bus leaves when the last is out. One sent for while the bus is still there gets off it too; only once it is pulling away does a later one mean another visit, after the first has gone. A click elsewhere does not skip it. Later visits play wide only when Home is visible at arrival and fold away with the room during travel. Reduced motion skips every ride, including the first. Built in `engine/arrival.ts` (the timeline, plain numbers), `engine/arrivals.ts` (who is on which visit), `engine/back-row.ts` (where it stops, and the way in round the furniture), `scene/objects/bus.ts` (the bus) and `scene/objects/Arrival.tsx` (the bus and its riders in the scene).
- **Growth.** An object changes form when its stage changes.

Each never blocks work. All but the arrival can be skipped with a click or a key and are under two seconds.

## Technology and budget

- three.js with its WebGPU renderer, which falls back to WebGL2 by itself. All shaders are written in three.js's node shading language (TSL). No GLSL: the older shader path does not run on the new renderer and would have to be rewritten.
- React Three Fiber for the scene, through its `createRoot` on a canvas the DOM owns, not its `<Canvas>` component: panels must be DOM children of the canvas, and `<Canvas>` cannot host them. The shell runs its own frame loop and steps Fiber by hand. Avoid helper libraries whose shadow and glass effects are written in GLSL.
- 60 frames per second on a recent laptop's integrated GPU. Pixel ratio capped at 2, dropping to 1.5 during travel if needed.
- At rest, cap at 30 frames per second. Pause rendering when the window is hidden.
- The rest of the app talks to the shell through a small API in `packages/shell` and never touches the camera:

```tsx
<Room objects board meetings level focusKey onPick moment accent dark path>   // a change of level or focusKey is travel
  <Panel id slot width height>real, editable DOM</Panel>      // slot places it; height defaults to the content's
</Room>
useShell()   // { path, travel(target), peek(panelId), fps }
detectPath() // "canvas" | "css3d" | "flat", with a ?shell= override
```

## Spike result

Run on 2026-11-24. CSS 3D and flat were run in Chromium 156. HTML-in-Canvas was run in Chrome 158, headless on a real GPU, at a pixel ratio of 2, on the real app.

| Claim | CSS 3D | Flat | HTML-in-Canvas |
|---|---|---|---|
| Editable panel, clicks and typing correct after it has moved | Proven | Proven | Proven: typed into a field, and clicked a control on a page reached by travel |
| Sharp at rest, 1:1 on device pixels | Proven | Proven | Proven: the canvas buffer is the device pixel size and text is as sharp as a flat page |
| Real soft shadow from the panel | Proven | No shadows | Proven |
| Travel in and out, retargets in mid-flight, particles | Proven | Cross-fades proven | Travel proven. Smoothness judged by eye only |
| Side panels drawn at an angle | Proven | | Proven as drawn. Clicks on an angled panel: not yet run |
| Steps down when it cannot draw | | | Proven |

Three things the run in Chrome 158 found, all fixed in `packages/shell`:
- The device-pixel box can report CSS pixels. The window's ratio is used when the two disagree.
- Before the canvas buffer has its size, the browser reports element sizes in a stretched grid. A panel's texture is capped at its own device pixels.
- A panel whose content does not change after it is placed is not listed in the paint event. Every panel still waiting for a draw is drawn on the next paint.

Found on 2026-12-03 and fixed in `scene/mount.tsx`: the browser's zoom changes the room's size in CSS pixels and leaves its device pixels as they were, so a watch on the device-pixel box alone never heard of it, and the room stayed at its old size in the top left of the window. The room is watched in both. Checked in Chrome 158, headless, with a page zoom standing in for the browser's: not yet with the real shortcut.

- Frame budget: 30 a second at rest, every frame in travel, none while hidden. Blurred 16 px or more behind something in front (the orb, the tiles, the published side), the room draws at a pixel ratio of 0.5, 30 a second while it moves and 20 at rest: the blur hides the detail and the GPU goes to what is in front (`engine/blur.ts`). One travel frame cost about 2 ms on an Apple GPU at 2048 by 1536. The test pane throttled its own frames, so 60 on screen was not observed directly.
- Not run on any path: text input with an input method, and a measured 60 frames a second on a real display.
- To finish the spike: open the demo in Chrome 157 or later with `?shell=canvas`, travel into a module, type in the panel, and run `eggSpike()` in the console. If it fails, the room steps down to CSS 3D and nothing else changes.

## Risks

- **New technology.** HTML-in-Canvas has been stable for one month, and three.js labels both its support for it and its WebGPU renderer as experimental. The shell spike in [12-build-phases.md](12-build-phases.md) must prove: sharp text at rest, correct clicks after movement, text input with an input method, and shadows from a panel. If it fails, the fallback path becomes the primary path and nothing else in the plan changes.
- **Chromium only.** Safari and Firefox get the fallback path. That is acceptable for an app that ships its own Chromium wrapper.
- **Battery.** Handled by the idle frame cap and pausing when hidden.
- **Scope creep.** The shell is a frame. Content stays flat and quiet.
