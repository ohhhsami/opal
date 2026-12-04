---
name: make-a-file
description: How to make a file in any common format (Word, Excel, CSV, PowerPoint, PDF, pictures, SVG, GIF, video, motion graphics, animated presentations, Lottie, Markdown, HTML, code, calendar, contacts) and hand it to the owner with a live preview inside Opal. Use whenever the owner asks for a file, a download, an export, a deck, a document to send, or anything that moves.
---

# Make a file

A file is free like a website: no page rules, no word limits. Make it as good as a top studio would. Write it, and every script, draft and test frame for it, in `.make/` in your working folder: git and the check never see that folder, so nothing needs moving or cleaning. Then hand it over:

- `file {path, name?, title?, topic?}` keeps it in the workspace. `render {path: an .html file, to: pdf|png|mp4|webm|gif, ...}` turns a web page into that format and keeps it in one step. Both return the file id.
- Its home is a page, previewed live like a website: a page whose only block is `{"component":"File","file":"<id>"}` is the file, full size (a deck to step through, a document to read, a video to play). Beside other blocks: `{"component":"File","file":"<id>","size":"small|medium|large"}`. Without a size it is a one-line link.
- While talking, both also put a card on the canvas that previews it. `show:false` when it goes straight onto a page.

Previewed inside Opal: PDF, docx, xlsx, xls, ods, csv, tsv, pptx, png, jpg, gif, webp, avif, svg, mp4, webm, mov, mp3, wav, m4a, ogg, flac, Lottie (.lottie, or .json with lottie in its name), html, md, txt, json, yaml, xml, ics, vcf, code. Anything else is kept and offered for download.

## Libraries Opal brings

Already installed, nothing to add. A `.cjs` script finds them with a plain `require`; in an `.mjs` script use `const require = (await import("node:module")).createRequire(process.env.EGG_LIBRARIES)`. Run it with `node make.cjs`. ffmpeg is on the path. Check each library's current docs online before relying on its API.

| Format | Library | Notes |
|---|---|---|
| Word .docx | `docx` | `Packer.toBuffer(doc)`. Real headings, styles, tables, images, page numbers |
| Excel .xlsx | `exceljs` | Styles, number formats, formulas, frozen header, column widths, several sheets. `xlsx` (SheetJS) for reading and quick conversions |
| CSV / TSV | none | Write it directly. UTF-8, a header row |
| PowerPoint .pptx | `pptxgenjs` | 16:9, a master slide, real charts and tables, speaker notes |
| PDF | `render` from HTML | Best for anything designed: `@page { size: A4; margin: 0 }` or a slide size, `break-after: page`. `pdfkit` for drawing a PDF by code |
| Picture .png | `render` with to:png | Or write SVG directly |
| Motion graphic, animated presentation | `render` with to:mp4 (or webm, gif) | See below |
| Lottie | write the JSON | Name it `*.lottie.json` |
| Calendar .ics, contact .vcf, Markdown, code, JSON | none | Write the text |

Python works too if it is on this computer, but do not rely on its packages being installed.

## Motion graphics and animated presentations

Write one HTML page that plays by itself from load, sized to the frame (1920x1080 by default; 1080x1920 for vertical, 1080x1080 for square). Then `render` it to mp4. The clock is controlled: every frame is exact, so use any technique: CSS keyframes, the Web Animations API, GSAP, Motion, canvas, WebGL, three.js, Paper Shaders, Lottie. Load libraries from a CDN.

- An animated presentation is a timeline of scenes: each scene enters, holds long enough to read, and leaves. Plan the seconds before writing: `seconds` is the total length.
- Motion with intent: ease in and out, stagger related parts, one focal movement at a time. Never everything moving at once.
- Real type from Google Fonts, a committed palette, real content. White and luminous unless the owner wants another look. No emoji.
- A GIF is for something short and small (under 10 seconds). Use mp4 otherwise.
- For sound, render the video, then add the audio track with ffmpeg in your own shell and hand the result over with `file`.
- Look at a frame before handing it over: `render` with `to:png, keep:false` writes it to `.make/` without keeping it in the workspace (pause the animation at the moment that matters with a `?t=` your page reads), or extract frames from a test video with ffmpeg and read them.

A live, clickable animated presentation inside Opal is a website instead (design-a-website skill). Make a video when the owner wants a file to keep, send or post.

## The bar

1. A document reads like a professional made it: real typographic hierarchy, consistent spacing, page numbers on long documents.
2. A spreadsheet works: typed cells, formulas that recalculate, a frozen and styled header, widths that fit, no merged-cell traps.
3. A deck has one idea per slide, large type, real charts, and the same master throughout.
4. Name the file for the owner: `Budget 2027.xlsx`, not `output.xlsx`.
5. Open or render what you made and check it before handing it over.
