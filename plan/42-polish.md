# 42 Polish

What this file is: an unseen pass that looks at pictures of the workspace's pages, writes tasks to make their layout nicer, and does them. Serves E1, E5, E6, E16, E18. The owner asked for it on 2026-12-03.

## Why

An assistant builds a page from its blocks and a wireframe in words; it never sees what it drew. A table with three columns of space beside it, a stat buried under a long list, a page folded into tabs because it holds too much: these show at a glance in a picture and not in the file. The polish pass is the eye.

## The pass

- Every 6 hours while the app is open, the scheduler asks for one (`apps/daemon/src/polish/polish.ts`). The first 6 hours after the daemon starts only start the clock.
- **Which pages.** Opal's own pages: not a record page, not a website, not a file shown alone. A page is pictured when it, the views it shows, or the size of their data (by order of size) changed since its last picture, or a week has passed. At most 6 a pass, most recently changed first.
- **The pictures.** Chrome on this computer, headless, opens the app at `?shot=<page id>`, which draws that page alone as a panel 960 by 820, with the workspace's theme, no room, voice or hands, and nothing counted as use (`apps/web/src/Shot.tsx`, `apps/daemon/src/polish/shoot.ts`).
- **The look.** One turn of the agent the assistants think with, at medium effort, with no Opal tools, nothing written and no memory: it reads the pictures with its own Read tool in the folder they are in (`runs/scratch/polish`). It is told each page's id, title, blocks and the views they show with their record counts, and what was changed on it after a look in the last 14 days. Billed as a check ([21-usage.md](21-usage.md)).
- **What it raises.** Clear problems a person sees at a glance: crowding, empty space, lopsided columns, a view far too tall or short, content folded or cut off, a presentation that does not fit the data, the key figure buried, repeats, text that explains. Never taste alone, colours or fonts (blocks have none), and never removing the owner's data, fields or views. At most 3 tasks a page. Most pages: none.

## Tasks

| Part | Rule |
|---|---|
| Title | At most 6 words |
| Why | At most 12 words: what the picture shows |
| Task | One to three sentences to the builder: which blocks, how |
| Status | `open`, `working`, `done`, `failed`, `dropped` |

- Stored in the workspace's `polish` table. Not shown anywhere. The id is the page and the title, so the same thing raised again is the same task: left alone while it waits, not raised again for 14 days after it was done or dropped, given up after failing twice.
- A new look waits until every task from the last one is worked.

## Doing them

- When tasks wait and Opal is free (no run of its own, the owner not talking for 3 minutes), the open tasks of one page, the oldest first, become one quiet run of Opal: `silent`, its own memory `polish`, origin `schedule`.
- **Opal builds it itself.** Opal otherwise only delegates; a polish run lifts that for itself (`builds` on the run) because it touches only the layout of one page. It is asked to change only that page and the views it shows, keep every record, field and view, follow the page rules, call check, and place no card, ask and offer nothing.
- It lands through the gate like any run ([11-git-and-history.md](11-git-and-history.md)): additive changes apply at once and are in the history with the request, so the owner can undo one there. Anything that would remove or retype waits for the owner as any held change does.
- A run that changed something marks its tasks done; one that ended with nothing to change, dropped; one that failed is tried once more. A run that could not start leaves them open.
- The page changed, so the next pass pictures it again: that is how a fix is checked.

## Off

Settings, Model keys, Polish (Off or 6 h). On by default.
