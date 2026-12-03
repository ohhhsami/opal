# 08 Pointing and gestures

What this file decides: how the app knows what you mean by "this", and how a hand in front of the camera moves a highlight over the app. Serves E12 in [00-brief.md](00-brief.md). The voice tools that act on a pointed target are in [07-stage-voice-canvas.md](07-stage-voice-canvas.md).

## One focus signal, three sources

The app keeps one focus signal: what the user is indicating right now.

```ts
{ ref, kind, label, source: "mouse" | "keyboard" | "hand", at }
```

- Every rendered block and field carries a stable address, for example `page:orders/view:main/record:r_123/field:status`. Egg renders all UI from specs, so every element has one for free.
- Mouse hover, keyboard focus and the hand's highlight all set the same signal.
- The voice model receives the signal as silent context when the user takes a turn, never when the pointer moves ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)). "This", "that" and "here" resolve to it.

Mouse plus voice ships first and already delivers "point and talk". The hand is a third source added later. Nothing else in the app knows which source was used.

## Acting on a target

With a target focused, the user speaks and the drawer behind the voice calls a page tool:

- "Set it to shipped" calls `select_option(ref, "shipped")`.
- "Put forty two here" calls `fill_field(ref, 42)`.
- "Summarise this" or "open that" work on any target.
- "What is this?" gets a one-sentence spoken answer. This replaces all helper text in the interface (E16). The answer draws on the reason the hatchling recorded for that block or field ([04-ui-library.md](04-ui-library.md)).
- "Split this into first and last name" changes the field itself ([03-pages-and-views.md](03-pages-and-views.md)).

Speech is the click. There is no pinch-to-click, because pinch is the least reliable hand signal. Holding the fist still for about 900 ms chooses what is lit when no speech follows, and the highlight fills while the hold runs, so the choice is seen coming.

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
| Fist position smoothing | median of 3, then one-euro with min cutoff 1, beta 0.006, derivative cutoff 1.5 |
| Dead zone | 4 px |
| Jump re-anchor | a move larger than 25% of the view width |
| Gesture on / off hold | 140 ms on, 120 ms off |
| Hand lost grace | 200 ms |
| Reach gain | 1.18 |
| Finger "straight" | on at 0.9, off at 0.82 |
| Handedness flip | 15 confident frames |
| Finger "curled" straightness | on at 0.62, off at 0.72 |
| Highlight linger after the fist opens | 800 ms, so speech can follow and the hand can be brought back |
| One step of the highlight | fist travel of 6% of the view width |
| A stop off to the side | costs 3 px for each px aside, and counts only if it is more ahead than aside |
| Dwell | 900 ms, within 32 px, once per stop |

The code keeps these in `packages/hands/src/constants.ts`. Change both together.

## Gestures

Keep the set small. Every gesture added is another one to misread.

| Gesture | Does |
|---|---|
| Fist | Moves the highlight, a step at a time. Held still, chooses what is lit |
| Two fists | On the canvas, zoom about the midpoint, clamped 0.1 to 4 |
| Open hand | Lets go. The highlight stays a moment, then goes |

No keyboard key is required to use the hand.

- A closed fist is the one hand that moves anything. The owner chose it over a pointing finger on 2026-12-03: it is easier to hold and steadier to read. A pointing finger does nothing.
- There is no grab: a fist no longer pans the canvas or scrolls a page. What is off screen is reached by mouse, keyboard or voice.
- Pose is read from the landmarks: straightness is a finger's chord over its length. The model's own gesture label only settles an unclear fist or palm.
- The fist's place is the middle of the palm.
- Zoom is sent as small steps. The caller multiplies and clamps.
- After a zoom, both fists must open before one fist can move the highlight.

## The highlight

Field-level precision from a laptop camera is the hard part. The answer is to stop needing precision: there is no cursor. One thing on screen is lit, and the fist moves the light from it to the next, as a TV remote does (E12).

- **Stops.** Cards, buttons and inputs a person can see: every element with `data-egg-ref`, and every plain button, input, link and editable text. Not inert, not faded out, not covered by something else. A page set aside behind the canvas offers nothing.
- **Only the innermost is a stop.** A card that holds buttons is not one, its buttons are. The one exception: an addressed thing that holds a single control (a field and its input, a card and its one button) is the stop, and the control is not.
- **Starting.** When the fist closes, the stop nearest to it is lit, however far. After that the fist's place no longer matters, only its travel.
- **Stepping.** Each time the fist has travelled one step, the highlight moves one stop that way: left, right, up or down, whichever the fist mostly went. A step takes the same travel whether the next stop is 8 px away or across the screen. A slanted move makes no step sideways. Going back takes a whole step back, so a hand at rest never flickers between neighbours.
- **The next stop.** One straight ahead always wins, however far, so a row stays a row and a column a column. With none straight ahead, the nearest off to the side, if it is more ahead than aside. At the edge the highlight stays.
- **Bringing the hand back.** Opening the hand keeps the highlight for the linger. A fist that closes again within it carries on from the lit stop, wherever the hand now is.
- **When the lit stop goes away** (a page changes, a sheet opens), the stop nearest to where it was is lit.
- **What shows.** The lit stop gets a ring in the accent colour with a soft tint and glow, taking the stop's own corners. It glides from stop to stop, leans a few px the way the fist is going so the next step is felt before it lands, and fills from the left while a hold runs. A small chip names what the hatchling will hear. A dot shows where the fist is only when there is nothing on screen to light.
- **What the voice hears.** The lit stop's address. A plain button inside a card speaks for the card. A plain button with no address around it says nothing to the voice, and shows no chip.
- Changes are pushed to the voice model after 250 ms of stability. The ring moves at once. The chip waits for the 250 ms.
- **Choosing.** A hold presses the control: the lit one, or the one inside the lit field or card. An input takes the keyboard.

## Calibration

- A per-camera profile (mirroring, hand swap) stored by camera name.
- A short guided setup the first time a camera is used. It can be skipped.

## The hands sheet

Turning hands on always goes through one sheet, so the camera is never a surprise (`apps/web/src/views/Hands.tsx`).

- **Before the camera.** One button turns it on, with one line saying the picture stays on this computer. If the camera was allowed before, the picture shows at once.
- **What the camera sees.** The picture, mirrored, with the hand drawn over it and a mark that says whether a hand is in view.
- **The setup, on the picture.** The two calibration steps appear over the picture, with Skip. "Set up again" repeats them.
- **The three moves.** Fist, two fists, open hand, each with what it does. A move lights up as you make it, so the sheet is learned by trying.
- **When it fails.** A blocked camera says so, says where to allow it, and offers to try again. No camera says that instead.
- **Which camera.** A picker, when there is more than one.
- While the sheet is open, the highlight moves over its buttons but a hold does not press anything.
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

- **Precision.** Removed by the highlight: nothing is aimed at.
- **A hold that was not meant.** The highlight is always on something, so a fist held still always chooses. Mitigated by the longer hold, the fill that shows it coming, and no hold while speech is active.
- **Arm fatigue.** The hand is optional and short. Mouse and keyboard remain the main way to use the app (E9).
- **Misread gestures.** Mitigated by the small gesture set, hold timers and speech as the click.
