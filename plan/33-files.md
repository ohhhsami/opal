# 33 Files

What this file decides: how an assistant makes a file in any common format, and how Opal shows it. Serves E1, E11, E16, E18.

## Free, like a website

A file is not an Opal page: no row budget, no word limits (owner, 2026-11-30). An assistant makes Word, Excel, CSV, PowerPoint, PDF, pictures, SVG, GIF, video, motion graphics, animated presentations, Lottie, Markdown, HTML, calendar, contact and code files. The same holds on Claude and on Codex.

## Making one

- **Its own tools.** The assistant writes the file, and every script, draft and test frame for it, in `.make/` in its run folder. Git never sees that folder (it is in the repository's exclude list) and the check skips it, so making a file never trips the gate.
- **Libraries Opal brings.** `docx`, `exceljs`, `xlsx` (SheetJS), `pptxgenjs` and `pdfkit` are daemon dependencies. At start the daemon puts its `node_modules` on `NODE_PATH` and in `EGG_LIBRARIES`, and ffmpeg on `PATH`, for every agent process it starts. A `.cjs` script finds them with a plain `require`. Nothing is installed per run.
- **`render`.** An HTML file the assistant wrote becomes `pdf`, `png`, `mp4`, `webm` or `gif`, through Chrome on this computer (`playwright-core`, channel chrome) and ffmpeg (the computer's, else `ffmpeg-static`). Video is recorded frame by frame on a stopped clock: `page.clock` holds timers, `requestAnimationFrame`, `Date` and `performance.now` at load and moves them one frame at a time, and every CSS and Web Animation is set to that frame. So any web technique animates exactly, however slowly a frame draws. Default 1920 by 1080, 30 frames a second, 5 seconds; up to 120 seconds and 60 frames. `keep: false` writes a test frame to `.make/` without keeping it.
- **`file`.** Keeps a made file in the workspace's `files` (source `hatchling:<id>`). Only from the run folder or the temporary folder, after resolving links; up to 1 GB.
- The `make-a-file` skill says which library makes which format, the bar for each, and how to plan a motion graphic.

## Showing one

Opal previews a file inside its own interface, in the page, never by sending it to another app:

| Look | Formats | How |
|---|---|---|
| PDF | pdf | pdf.js, every page drawn to the width, read top to bottom |
| Word | docx, dotx | docx-preview, the printed pages scaled to the space |
| Sheet | xlsx, xlsm, xls, ods, csv, tsv | SheetJS, a grid with each sheet as a tab |
| Slides | pptx, potx | `@aiden0z/pptx-renderer`, one slide at a time, arrows and keys |
| Picture, motion, sound | png, jpg, gif, webp, avif, svg, mp4, webm, mov, mp3, wav, m4a, ogg, flac | The browser's own, video seekable through byte ranges |
| Lottie | .lottie, or .json with lottie in its name | dotLottie web player |
| HTML | html | A sandboxed Embed frame |
| Text | md (rendered), txt, json, yaml, xml, ics, vcf, code | Read-only |

Anything else is kept and offered for download. Each library loads only when a file of its kind is first shown. Download and full screen sit in the corner. Full screen moves the live preview out of the drawn room panel and returns it to its card on exit (E11, E18).

Where a file is shown:
- **A page.** A page whose only block is `File` is the file, full size between the rails, like a website. Beside other blocks, `File` with a `size` previews it at that height; without a size it is a one-line link.
- **The canvas.** While talking, `file` and `render` also place a `file` card that previews it; `show: false` skips the card. Keeping the card makes a page with the File block.
- **A conversation.** A file attached to a bubble is its name on a chip; a picture is shown as itself. A press opens the file in a pop-up over the conversation, which stays open (the owner, 2026-12-06); never a new browser tab. A reply kept as a file ([09-cloud-halves.md](09-cloud-halves.md)) is drawn as the chip alone, without the line it was posted with.
- **From search.** The words inside a kept file are searched ([02-data-model.md](02-data-model.md)). A hit opens the page or the record that shows the file, else the file by itself in a sheet.

The format table lives in `@egg/schema` (`files.ts`), shared by the daemon and the page.
