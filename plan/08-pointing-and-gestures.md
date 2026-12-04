# 08 Pointing and gestures

What this file decides: how the app knows what you mean by "this", and how a hand in front of the camera moves a highlight over the app. Serves E12 in [00-brief.md](00-brief.md). The voice tools that act on a pointed target are in [07-stage-voice-canvas.md](07-stage-voice-canvas.md).

## One focus signal, three sources

The app keeps one focus signal: what the user is indicating right now.

```ts
{ ref, kind, label, source: "mouse" | "keyboard" | "hand", at }
```

- Every rendered block and field carries a stable address, for example `page:orders/view:main/record:r_123/field:status`. Opal renders all UI from specs, so every element has one for free.
- Mouse hover, keyboard focus and the hand's highlight all set the same signal.
- The voice model receives the signal as silent context when the user takes a turn, never when the pointer moves ([07-stage-voice-canvas.md](07-stage-voice-canvas.md)). "This", "that" and "here" resolve to it.

Mouse plus voice ships first and already delivers "point and talk". The hand is a third source added later. Nothing else in the app knows which source was used.

## Acting on a target

With a target focused, the user speaks and the drawer behind the voice calls a page tool:

- "Set it to shipped" calls `select_option(ref, "shipped")`.
- "Put forty two here" calls `fill_field(ref, 42)`.
- "Summarise this" or "open that" work on any target.
- "What is this?" gets a one-sentence spoken answer. This replaces all helper text in the interface (E16). The answer draws on the reason the assistant recorded for that block or field ([04-ui-library.md](04-ui-library.md)).
- "Split this into first and last name" changes the field itself ([03-pages-and-views.md](03-pages-and-views.md)).

Speech is the click. A hand that points presses nothing and opens nothing, however long it rests (owner, 2026-12-03). There is no pinch-to-click. The one press by hand is the acting hand's fist: closed on what is lit and held still for about 700 ms, it presses it (owner, 2026-12-04). The highlight fills while the hold runs, so the press is seen coming.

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
| Hand position smoothing | median of 3, then one-euro with min cutoff 1, beta 0.006, derivative cutoff 1.5 |
| Dead zone | 4 px |
| Two fists count as together | closed within 500 ms of each other |
| A hold that presses | 700 ms, within 32 px, once per closing of the fist |
| Jump re-anchor | a move larger than 25% of the view width |
| Gesture on / off hold | 140 ms on, 120 ms off |
| Hand lost grace | 200 ms |
| Reach gain | 1.18 |
| Finger "straight" | on at 0.9, off at 0.82 |
| Handedness flip | 15 confident frames |
| Finger "curled" straightness | on at 0.62, off at 0.72 |
| Highlight linger after the hand stops pointing | 800 ms, so speech can follow and the hand can be brought back |
| One step of the highlight | hand travel of 6% of the view width |
| A stop off to the side | costs 3 px for each px aside, and counts only if it is more ahead than aside |

The code keeps these in `packages/hands/src/constants.ts`. Change both together.

## Gestures

Keep the set small. Every gesture added is another one to misread.

| Gesture | Does |
|---|---|
| Left hand, open | Points: moves the highlight, a step at a time |
| Left fist | Acts on what is lit. A card on the canvas is moved. Anything else is pressed, by holding still; moved instead, the fist scrolls a long read |
| Right fist | Points too: moves the highlight, a step at a time |
| Both fists, closed together | On the canvas, zoom about the midpoint, clamped 0.1 to 4 |

No keyboard key is required to use the hand.

- **One hand does it all** (owner, 2026-12-04): the left, open, moves the highlight; closed, it acts on what is lit. So pointing and acting are one movement of one hand. The right fist only points, for those who would rather hold a thing lit with one hand and act with the other. The right hand, open, does nothing. The owner can swap the two, in the hands sheet. The choice is kept on this computer.
- The pointing fist has the say: while it is closed, the other hand's open palm moves nothing. A pointing finger does nothing.
- **Closing the fist does not step the highlight.** A hand half way between open and closed is not read, and while the fist is closed the highlight holds still, so what is acted on stays lit.
- **What the fist acts on** is settled as it closes. On the canvas, a lit card, or the card around a lit button, is moved as a press on it by mouse would move it, and kept where it is let go. The canvas itself is not moved by hand (owner, 2026-12-04).
- **A hold presses** anything that is not a card on the canvas. The control pressed is the lit one, or the one inside the lit field or card, and an input takes the keyboard. A fist that travels more than 32 px is dragging: it presses nothing until it has opened and closed again. One closing presses once at most, and only what was lit as it closed. Nothing lit, nothing pressed. In the hands sheet a hold presses nothing: moves are only tried there.
- **Zoom or two jobs.** Two fists zoom only if they closed within 500 ms of each other. Closed further apart, each hand does its own job: this is how a card is held lit by one fist and moved by the other.
- Which hand is which comes from the model, steadied (a flip takes 15 confident frames), and from the camera's short setup, which asks for the right hand.
- Pose is read from the landmarks: straightness is a finger's chord over its length. The model's own gesture label only settles an unclear fist or palm.
- The fist's place is the middle of the palm.
- Zoom is sent as small steps. The caller multiplies and clamps.
- After a zoom, both fists must open before either does its own job.

## The highlight

Field-level precision from a laptop camera is the hard part. The answer is to stop needing precision: there is no cursor. One thing on screen is lit, and the hand moves the light from it to the next, as a TV remote does (E12). "The hand" below is whichever is pointing: the acting hand open, or the pointing hand's fist.

- **Stops.** Cards, buttons and inputs a person can see: every element with `data-egg-ref`, and every plain button, input, link and editable text. Not inert, not faded out, not covered by something else. A page set aside behind the canvas offers nothing.
- **Only the innermost is a stop.** A card that holds buttons is not one, its buttons are. The one exception: an addressed thing that holds a single control (a field and its input, a card and its one button) is the stop, and the control is not.
- **Starting.** When the hand starts to point, the stop nearest to it is lit, however far. After that the hand's place no longer matters, only its travel.
- **Stepping.** Each time the fist has travelled one step, the highlight moves one stop that way: left, right, up or down, whichever the fist mostly went. A step takes the same travel whether the next stop is 8 px away or across the screen. A slanted move makes no step sideways. Going back takes a whole step back, so a hand at rest never flickers between neighbours.
- **The next stop.** One straight ahead always wins, however far, so a row stays a row and a column a column. With none straight ahead, the nearest off to the side, if it is more ahead than aside. At the edge the highlight stays.
- **Bringing the hand back.** A hand that stops pointing (the fist opens, the open hand drops or relaxes) keeps the highlight for the linger. Pointing again within it carries on from the lit stop, wherever the hand now is.
- **When the lit stop goes away** (a page changes, a sheet opens), the stop nearest to where it was is lit. If for a moment there is no stop at all, the place is kept until there is one.
- **What shows.** The lit stop gets a ring in the accent colour with a soft tint and glow, taking the stop's own corners. It glides from stop to stop, leans a few px the way the fist is going so the next step is felt before it lands, and fills from the left while a hold runs. A small chip names what the assistant will hear. A dot shows where the fist is only when there is nothing on screen to light.
- **What the voice hears.** The lit stop's address. A plain button inside a card speaks for the card. A plain button with no address around it says nothing to the voice, and shows no chip.
- Changes are pushed to the voice model after 250 ms of stability. The ring moves at once. The chip waits for the 250 ms.

## Calibration

- A per-camera profile (mirroring, hand swap) stored by camera name.
- A short guided setup the first time a camera is used. It can be skipped.

## The hands sheet

The first time hands are turned on, it is through one sheet, so the camera is never a surprise (`apps/web/src/views/Hands.tsx`). After that the hand button only turns them on and off (owner, 2026-12-04).

- **Before the camera.** One button turns it on, with one line saying the picture stays on this computer. If the camera was allowed before, the picture shows at once.
- **What the camera sees.** The picture, mirrored, with the hand drawn over it and a mark that says whether a hand is in view.
- **The setup, on the picture.** The two calibration steps appear over the picture, with Skip. "Set up again" repeats them.
- **The four moves.** Left hand open, left fist, right fist, both fists, each with what it does. A move lights up as you make it, so the sheet is learned by trying, and so you see which hand the camera takes for which.
- **Swap hands.** One button gives the two hands each other's part. The moves are renamed at once.
- **When it fails.** A blocked camera says so, says where to allow it, and offers to try again. No camera says that instead.
- **Which camera.** A picker, when there is more than one.
- **The hand button** turns hands off when they are on. Off, it opens the sheet only if hands have never come on on this computer; after that it turns them on at once, with the camera last picked. The top bar's lit hand and dot say the camera is on.
- **Settings** has a row, Hands, with Set up: the way back to the sheet at any time.
- A camera never used before still gets its short setup: the sheet opens for it, once. A start from the button that fails says why in one line.
- Two steps: show the right hand (sets hand swap), then move it to the right (sets mirroring).

## Testing without a camera

Include a fake-hand driver, switched on by a URL flag, that replays recorded landmark tracks. Gesture logic must be testable without a person waving at a laptop.

- The flag is `?hands=fake`.
- Tracks can be synthesised in code or recorded from a live camera. In the app, a track put at `window.__eggHandTrack` before hands are turned on is replayed in place of the built-in tour.
- All gesture logic is one pure engine: landmark frames in, events out. The camera and the DOM sit outside it.

## Model and wasm files

- The package is `packages/hands`. The app serves `packages/hands/assets` at `/hands/`.
- `node packages/hands/scripts/fetch-model.ts` fills that folder: the wasm files copied from the library, and `gesture_recognizer.task` downloaded once from Google's model store, checked against a pinned hash.
- The folder is not committed. Run the script after a fresh checkout.

## Risks

- **Precision.** Removed by the highlight: nothing is aimed at.
- **Arm fatigue.** The hand is optional and short. Mouse and keyboard remain the main way to use the app (E9).
- **Misread gestures.** Mitigated by the small gesture set and hold timers. A press takes two things at once, a stop lit by one hand and the other fist held still on it, so one misread does not press.
- **A hand taken for the other.** The wrong job runs. Mitigated by the steadied reading, the setup, and the sheet lighting the move it sees.
