# 08 Pointing and gestures

What this file decides: how the app knows what you mean by "this", and how the camera drives the canvas. Serves E12 in [00-brief.md](00-brief.md). The voice tools that act on a pointed target are in [07-stage-voice-canvas.md](07-stage-voice-canvas.md).

## One focus signal, three sources

The app keeps one focus signal: what the user is indicating right now.

```ts
{ ref, kind, label, source: "mouse" | "keyboard" | "hand", at }
```

- Every rendered block and field carries a stable address, for example `page:orders/view:main/record:r_123/field:status`. Egg renders all UI from specs, so every element has one for free.
- Mouse hover, keyboard focus and the hand pointer all set the same signal.
- The voice model receives the signal as silent context when the user takes a turn, never when the pointer moves ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)). "This", "that" and "here" resolve to it.

Mouse plus voice ships first and already delivers "point and talk". The hand is a third source added later. Nothing else in the app knows which source was used.

## Acting on a target

With a target focused, the user speaks and the drawer behind the voice calls a page tool:

- "Set it to shipped" calls `select_option(ref, "shipped")`.
- "Put forty two here" calls `fill_field(ref, 42)`.
- "Summarise this" or "open that" work on any target.
- "What is this?" gets a one-sentence spoken answer. This replaces all helper text in the interface (E16). The answer draws on the reason the hatchling recorded for that block or field ([04-ui-library.md](04-ui-library.md)).
- "Split this into first and last name" changes the field itself ([03-pages-and-views.md](03-pages-and-views.md)).

Speech is the click. There is no pinch-to-click, because pinch is the least reliable hand signal. A dwell of about 600 ms selects when no speech follows.

A destructive action through pointing and voice needs a spoken yes or a real click.

## Hand tracking pipeline

- **Model.** MediaPipe Tasks Vision, version 1.2 or later: hand landmarks with the gesture classifier, two hands. It is actively maintained, and no browser hand model with better published accuracy was found. Bundle the library and model files with the app. Do not load them from a CDN.
- **Where it runs.** In a worker if the browser allows it, so the UI thread stays free. Use the GPU, and fall back to CPU.
- **Camera.** 1280 by 720, mirrored. A camera indicator is always visible while it is on: in the app, the hand in the top bar stays out of the arrow, lit, with a dot. Frames never leave the machine. Off by default.
- **Rate.** Detect at most every 28 ms.

Starting constants. Begin from these and tune them by feel:

| Thing | Value |
|---|---|
| Landmark smoothing (one-euro filter) | min cutoff 2, beta 8, derivative cutoff 4 |
| Pointer smoothing | median of 3, then one-euro with min cutoff 1, beta 0.006, derivative cutoff 1.5 |
| Pointer dead zone | 4 px |
| Jump re-anchor | a move larger than 25% of the view width |
| Gesture on / off hold | 140 ms on, 120 ms off |
| Hand lost grace | 200 ms |
| Reach gain | 1.18, so the edges are reachable without stretching |
| Index "pointing" straightness | on at 0.9, off at 0.82 |
| Handedness flip | 15 confident frames |
| Finger "curled" straightness | on at 0.62, off at 0.72 |
| Pointer linger after the index relaxes | 800 ms, so speech can follow |
| Snap radius / hysteresis | 56 px / 24 px |
| Dwell | 600 ms, within 32 px, once per target |

The code keeps these in `packages/hands/src/constants.ts`. Change both together.

## Gestures

Keep the set small. Every gesture added is another one to misread.

| Gesture | On the canvas | On the app |
|---|---|---|
| Point (index extended) | Moves the pointer | Moves the pointer, snaps to targets |
| Fist, held | Grabs: pans the canvas, or carries the card under it | Scrolls |
| Two fists | Zoom about the midpoint, clamped 0.1 to 4 | None |
| Open palm | Releases | Releases |

No keyboard key is required to use the hand.

- Pose is read from the landmarks: straightness is a finger's chord over its length. The model's own gesture label only settles an unclear fist or palm.
- Point means the index is straight and at most one other finger is.
- Zoom is sent as small steps. The caller multiplies and clamps.
- After a zoom, both fists must open before one fist can pan.

## Snapping

Field-level precision from a laptop camera is the hard part. The answer is to stop needing precision.

- The pointer attaches to the nearest addressable target within a radius.
- It stays attached until the hand clearly moves to another target, so it does not flicker between neighbours.
- "Clearly" means the other target is nearer by more than the hysteresis. A field inside a card takes over once the pointer is well inside it.
- The attached target gets a ring and a small chip with its name. The chip shows the user exactly what the hatchling will hear.
- Target changes are pushed to the voice model after 250 ms of stability. The ring moves at once. The chip waits for the 250 ms.
- Targets are DOM elements with `data-egg-ref`, `data-egg-kind` and `data-egg-label`, and only those a person can see: not inert, not faded out, not covered by something else. A page set aside behind the canvas offers nothing.

## Calibration

- A per-camera profile (mirroring, hand swap) stored by camera name.
- A short guided setup the first time a camera is used. It can be skipped.

## The hands sheet

Turning hands on always goes through one sheet, so the camera is never a surprise (`apps/web/src/views/Hands.tsx`).

- **Before the camera.** One button turns it on, with one line saying the picture stays on this computer. If the camera was allowed before, the picture shows at once.
- **What the camera sees.** The picture, mirrored, with the hand drawn over it and a mark that says whether a hand is in view.
- **The setup, on the picture.** The two calibration steps appear over the picture, with Skip. "Set up again" repeats them.
- **The four moves.** Point, fist, two fists, open palm, each with what it does. A move lights up as you make it, so the sheet is learned by trying.
- **When it fails.** A blocked camera says so, says where to allow it, and offers to try again. No camera says that instead.
- **Which camera.** A picker, when there is more than one.
- While the sheet is open, holding a point does not press anything.
- The hand button turns hands off when they are on, and opens the sheet when they are off. Settings has a row for it too.
- Two steps: show the right hand (sets hand swap), then move it to the right (sets mirroring).

## Testing without a camera

Include a fake-hand driver, switched on by a URL flag, that replays recorded landmark tracks. Gesture logic must be testable without a person waving at a laptop.

- The flag is `?hands=fake`.
- Tracks can be synthesised in code or recorded from a live camera.
- All gesture logic is one pure engine: landmark frames in, events out. The camera and the DOM sit outside it.

## Model and wasm files

- The package is `packages/hands`. The app serves `packages/hands/assets` at `/hands/`.
- `node packages/hands/scripts/fetch-model.ts` fills that folder: the wasm files copied from the library, and `gesture_recognizer.task` downloaded once from Google's model store, checked against a pinned hash.
- The folder is not committed. Run the script after a fresh checkout.

## Risks

- **Precision.** Mitigated by snapping. Prove it with a spike before building the rest.
- **Arm fatigue.** Pointing is optional and short. Mouse and keyboard remain the main way to use the app (E9).
- **Misread gestures.** Mitigated by the small gesture set, hold timers and speech as the click.
