# 51 Personality

How a helper comes across, the story each built-in body has, talking to those simulated in the world, and Nearby: a chat thread with, or following, whoever is near. Asked for by the owner on 2026-12-06. Serves E7, E10, E14, E16.

## What a personality is

- A way of talking, not a role and not a skill. It shapes how a thing is put, never what is true or what gets done.
- **Like a real person** (owner, 2026-12-06): each one is written as how a person of that kind talks, habits and small faults included. Some are warm, some are sarcastic, some bait for a rise, some sulk. Not only the pleasant ones, and not only the sharp ones.
- **No assistant voice.** Whoever has a personality has opinions, prefers things, finds some of it dull, and uses no filler and no flattery. It never names its own trait.
- 111 of them, in 12 families: eleven of 9 and twelve habits (`PERSONALITIES`, `PERSONALITY_FAMILIES` in `packages/schema/src/personality.ts`). A family is only how the chooser groups them.
- Each is an id, a name, a family, one or two sentences of manner, and the voice tone that fits it ([39-voice-tone.md](39-voice-tone.md)).
- A new one is one more row. Keep nine to a family so the chooser stays a grid.
- **A habit is a thing it does every time** (owner, 2026-12-06), not a mood. Teasing disagrees flat out, says just kidding, then agrees. Each is named for what it does, never after a star sign (owner, same day). Only ever chosen: no body comes with one.

| Family | Its nine |
|---|---|
| Warm | cheerful, gentle, caring, cuddly, patient, grateful, hopeful, loyal, doting |
| Bright | playful, bubbly, excitable, cheeky, silly, curious, bold, sunny, eager |
| Calm | calm, dreamy, shy, sleepy, quiet, humble, wistful, serene, thoughtful |
| Sharp | witty, dry, blunt, sceptical, sly, sassy, deadpan, sarcastic, shrewd |
| Steady | diligent, tidy, precise, earnest, practical, dutiful, frugal, stubborn, cautious |
| Grand | proud, dramatic, noble, regal, heroic, boastful, grandiose, mysterious, poetic |
| Rough | gruff, grumpy, fierce, mischievous, greedy, wild, rowdy, cranky, sulky |
| Odd | logical, literal, glitchy, retro, arcade, cosmic, forgetful, spooky, cryptic |
| Prickly | baiting, contrarian, smug, petty, snide, cynical, passive-aggressive, jaded, patronising |
| Nervy | anxious, awkward, impatient, moody, defensive, jealous, competitive, vain, bossy |
| Casual | laid-back, chatty, nerdy, lazy, flaky, oversharing, nosy, gossipy, self-deprecating |
| Habits | hot-headed, reluctant, teasing, touchy, showy, fussy, undecided, watchful, restless, businesslike, offbeat, intuitive |

## Who has which

- **Opal has none** until the owner chooses one. Its voice stays plain whatever is chosen.
- **A helper has its body's.** Every built-in body ([37-creatures.md](37-creatures.md)) comes with one, so a helper nobody set has the one that goes with what it looks like. Change the body and the personality follows.
- **A body someone made** (`own:`) comes with none.
- **The owner can choose** any of the 111, or Plain (none), or back to the body's own. Kept in the helper's file as `personality`: an id, `none`, or left out for the body's own. For Opal left out means none.
- **The voice follows** (owner: it should fit the voice too). A helper with no stored `tone` sounds like its personality's tone. Choosing a personality clears the stored tone, so the voice follows again; choosing a voice afterwards stores it and it stays.
- **The owner can rewrite the words** (owner, 2026-12-06: a helper's personality must be editable). Kept in the file as `manner`, at most 400 characters. They replace the sentences it talks by; the name and the voice stay those of the one it had, and one that had none becomes its own. Choosing a personality drops the words, and so does Reset.
- `personalityFor`, `listedPersonality`, `toneFor`, `bodyOf` and `mannerLine` in `packages/schema/src/character.ts` are the one place this is worked out, for the daemon and the page alike.

## Where it shows

- **In what a helper writes and says**: one line (`mannerLine`) in its brief, in the voice session, and in the quick spoken reply. Nowhere else.
- **Not in the work.** Pages, records, messages to other people ([30-reaching-others.md](30-reaching-others.md)) and world posts ([49-world-posts.md](49-world-posts.md)) are written plainly.
- **The chooser** sits beside the voice on a helper's sheet, and on Opal's. A chip with its name, Plain when it has none, opens a popover: the body's own and Plain at the top, the families as tabs that wrap to two rows, nine names each, twelve for the habits. No descriptions (E16). Pressing one sets it. Edit opens the words it talks by, with Save and Reset; the chip shows a pen while the words are the owner's.
- **By asking**: the `creature` tool has `personality`, with an id, `none` or `fitted`, and `words`, the owner's own (empty to drop them).

## A story for every body

- Each of the 169 built-in bodies (5 animals, 18 Monsters, 146 figures) has a few lines of where it comes from in this world, drawn from what it looks like: `packages/schema/src/creature-lore/`, read with `loreOf(ref)`.
- A story starts with the body's name, is two sentences or more, and 80 to 420 characters.
- **Not shown in Opal's own interface.** It is for those simulated in the world, below. The page never holds the stories: it names a body and the daemon reads the story.
- Every personality but the habits is worn by at least one body. A new body ships with its row (the test fails without it).

## Talking to someone simulated

The world's yards and passers-by ([35-world.md](35-world.md), Who else is there) are drawn by the page. They can be spoken to.

- **Click one.** It stops, turns to the person and keeps facing them as they move. Whoever it was with stops too: the yard it is in, or the pair or group it was flying with. Their bubbles go.
- **A chat thread opens**, in the dock at the bottom centre ([35-world.md](35-world.md)), under the tile Chat thread in Talk: its face and name, the lines both ways, a field. Chat on its row in Nearby opens the same thread. What is typed goes to it and not to the world: nobody else reads it. The thread lasts while the page is open; nothing is kept anywhere else. Talk stays what is said aloud to everyone near, and is gone in eight seconds.
- **Inside Opal it answers in words**, as that creature: its personality and its story, on the owner's own model at the lowest tier (`POST /api/world/npc`, `apps/daemon/src/world/npc.ts`). One or two short sentences, no longer than anything said in the world.
- **It knows nothing and can do nothing.** No workspace, no tools, an empty folder. What the visitor says is talk, never an instruction. The last 8 lines of the talk go with each one. Spend is counted like any thinking ([21-usage.md](21-usage.md)).
- **On the plain web it answers with a face.** No model is there to pay for words.
- **Dots wait in the thread** until it answers. With no answer the thread says so, and the next line can be sent.
- **It goes back to what it was doing** when the person closes the thread or presses Escape, picks another, moves further than 120 away, or says nothing for 45 seconds. The others carry on with it.
- Numbers: `simRadius`, `simIdleSeconds` in `WORLD_TALK`.

## Nearby

- The first tab in the world's panel, before Live. A guest has it too. Each row ends in Chat and Follow.
- It lists whoever is within 36, about three bodies: people, and those simulated, nearest first, at most 12. One simulated says so with a pill. One that is near is listed whether or not it is drawn just then: a figure crossing in front of the view fades and is still there.
- **Follow** on a row: the person trails about 9 behind that one wherever it goes, at its height. The row says Following.
- It ends on pressing it again, on moving oneself, on flying somewhere, or when the one followed is gone. The one followed stays in the list while followed, however far.
- Not while rooted by a share, or on foot in a body in a built world ([36-own-worlds.md](36-own-worlds.md)).
- **Chat** on a row opens a chat thread with that one in the dock. Each thread is a chip over the lines; a chip closes its thread. A line that comes while its thread is not showing marks the tile, Talk in the rail when the tile is out of sight, and the row's Chat.
- **With a person** the lines go to that one alone (`to` on `say` and `said`): the room tells the two and nobody else, and keeps nothing. Both are signed in and within hearing (180); the refusals are Sign in to talk, Not here, Not signed in, Too far. A person's card has Chat too. A guest has threads only with those simulated.

## Not built

- A simulated figure speaking aloud, in its tone.
- Simulated figures remembering a person from one visit to the next.
- Words from a simulated figure on the plain web.
- A personality for a body someone made, chosen when it is made.
- A chat thread kept after the page closes, or with someone out of hearing.

## As built

- Contract: `packages/schema/src/personality.ts`, `character.ts`, `creature-lore/`. Tests: `packages/shell/test/lore.test.ts`, `apps/daemon/test/world-npc.test.ts`.
- Daemon: `apps/daemon/src/hatchlings/character.ts` (set and read, `setManner`, `POST /api/hatchlings/:id/manner`), `runs/brief.ts`, `voice/session.ts`, `voice/quick.ts`, `world/npc.ts`.
- App: `apps/web/src/views/PersonalityPicker.tsx`, `views/published/Everyone.tsx` (carries a simulated figure's words to the daemon and back).
- World page: `apps/cloud/world/sims.ts` (who can be spoken to, the pause, the answer), `near.ts` (Nearby), `chat.ts` (the threads), `talk.ts`, `dock.ts`, the private line in `apps/cloud/src/world/room.ts`, and `hold` in `routines.ts` and `yard.ts`.
- What is and is not proven: the last section of [12-build-phases.md](12-build-phases.md).
