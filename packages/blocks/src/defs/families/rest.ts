import { z } from "zod";
import { defineBlock } from "../define.ts";
import { action } from "../actions.ts";
import { bound, children, hatchlingRef, items, number, oneOf, pageRef, raw, text, viewRef } from "../props.ts";
import { ICONS } from "../icons.ts";
import { VIEW_ROWS } from "./collection.ts";

const icon = () => oneOf(ICONS as unknown as [string, ...string[]]).optional();

// Navigation
defineBlock({ name: "SidebarTree", family: "navigation", oneLine: "The tree of pages", useWhen: "A page that is a map of part of the egg", props: { root: pageRef().optional() }, editable: [], rows: 8 });
defineBlock({ name: "Breadcrumbs", family: "navigation", oneLine: "The true path to the current page", useWhen: "Rarely: the shell already shows it", props: {}, editable: [], rows: 1 });
defineBlock({ name: "SearchPalette", family: "navigation", oneLine: "A search box over pages, records, hatchlings and actions", useWhen: "A home page where search is the main way in", props: { placeholder: text({ role: "placeholder" }).optional() }, editable: ["placeholder"], rows: 1 });
defineBlock({ name: "FolderView", family: "navigation", oneLine: "A file browser of folders inside folders holding references to pages, views, records and files",
  useWhen: "The root of a page of kind folder. The user arranges it freely. An item with in sits inside the folder item whose ref that is; a folder item's ref is its own id such as d_trips",
  props: { items: items({ kind: oneOf(["folder", "page", "view", "record", "file"]), ref: raw(z.string().max(80), "the id of the thing, or for a folder its own id d_<slug>"), label: text({ maxWords: 4 }).optional(), in: raw(z.string().max(80), "the ref of the folder it sits in. Left out: the top").optional() }, { min: 0, max: 300 }), look: oneOf(["list", "grid"]).optional() }, editable: ["items", "look"], rows: 10 });
defineBlock({ name: "LinkCard", family: "navigation", oneLine: "A card that opens a page", useWhen: "A home page pointing to its modules or pages", props: { page: pageRef(), label: text({ maxWords: 3 }).optional(), icon: icon() }, editable: ["label"], rows: 2 });

// Sheet
defineBlock({ name: "Sheet", family: "sheet", oneLine: "A free grid where any cell holds text, a number or a formula such as =A1+B2", useWhen: "Loose calculations that are not records", notFor: "Records (use a view with formula fields)",
  props: { columns: number({ min: 1, max: 12 }), rows: number({ min: 1, max: 40 }), cells: raw(z.record(z.string().regex(/^[A-L][0-9]{1,2}$/), z.string().max(200)), 'cell text by address, e.g. {"A1":"Rent","B1":"1200"}'), size: oneOf(["small", "medium", "large", "fill"]).optional() },
  editable: ["cells"], tags: ["user-text"], rows: (p) => VIEW_ROWS[(p.size as "small") ?? "medium"] });

// Presentation
defineBlock({ name: "Deck", family: "presentation", oneLine: "Slides shown one at a time, with a present mode", useWhen: "The root content of a page of kind deck", props: { children: children({ max: 40 }) }, editable: [], rows: 14 });
defineBlock({ name: "Slide", family: "presentation", oneLine: "One page of a deck: a title, up to four blocks, and its art in a tone", useWhen: "Inside a Deck. Give each its own tone, and a visual or a picture that fits what it says",
  allowedParents: ["Deck"],
  props: {
    title: text({ role: "heading" }).optional(), children: children({ max: 4 }),
    tone: oneOf(["green", "amber", "red", "blue", "violet"]).optional(),
    visual: oneOf(["mesh", "grain", "orbit", "metaballs", "warp", "swirl", "smoke", "rays", "cells", "neuro", "waves", "none"]).optional(),
    icon: icon(),
    image: raw(z.string().max(2000), "a picture's id from the picture tool, or an https URL").optional(),
  },
  editable: ["title"], rows: 12 });
defineBlock({ name: "SpeakerNotes", family: "presentation", oneLine: "Notes for the presenter, hidden while presenting", useWhen: "Inside a Slide", allowedParents: ["Slide"], props: { text: text({ role: "body", maxWords: 200, rich: true }) }, editable: ["text"], tags: ["user-text"], rows: 0 });

// Media
defineBlock({ name: "Image", family: "media", oneLine: "A picture", useWhen: "Showing one image the user chose", props: { src: raw(z.string().max(2000), "an attachment id or an https URL"), alt: text({ maxWords: 8 }).optional(), size: oneOf(["small", "medium", "large"]).optional() }, editable: [], rows: (p) => ({ small: 4, medium: 7, large: 10 })[(p.size as "small") ?? "medium"] });
defineBlock({ name: "File", family: "media", oneLine: "A file the user can open or download. With a size, a live preview: PDF, Word, Excel, CSV, PowerPoint, pictures, video, audio, Lottie, HTML, Markdown, text", useWhen: "A document, sheet, deck or video on a page. Alone on a page it is shown full size, like a website", props: { file: raw(z.string().max(200), "an attachment id"), label: text({ maxWords: 4 }).optional(), size: oneOf(["small", "medium", "large"]).optional() }, editable: ["label"], rows: (p) => (p.size ? ({ small: 5, medium: 8, large: 12 })[p.size as "small"] : 1) });
defineBlock({ name: "Bookmark", family: "media", oneLine: "A saved link with its title", useWhen: "Keeping a web page at hand", props: { url: raw(z.string().url().max(2000), "an https URL"), title: text({ role: "heading" }).optional() }, editable: ["title"], rows: 1 });
defineBlock({ name: "Diagram", family: "media", oneLine: "A Mermaid diagram", useWhen: "Structure or flow: a sitemap, a process, a hierarchy", notFor: "Charts of data (use Chart)", props: { mermaid: raw(z.string().max(4000), "Mermaid source"), size: oneOf(["small", "medium", "large"]).optional() }, editable: [], rows: (p) => ({ small: 5, medium: 8, large: 12 })[(p.size as "small") ?? "medium"] });
defineBlock({ name: "Embed", family: "media", oneLine: "A website or custom visual: any HTML, CSS and JavaScript, with page data access and full screen", useWhen: "A website for people other than the owner to visit or act on, or a visual no block can draw. Alone on a page it is a whole website, written as real files in sites/<page id>/", notFor: "Anything a block already does. A tracker, dashboard or tool for the owner alone: that is a page of blocks",
  props: { html: raw(z.string(), "HTML of any size: a whole document or a fragment").optional(), site: raw(z.string().regex(/^[A-Za-z0-9_-]+$/), "a folder in sites/ holding index.html and its own files").optional(), size: oneOf(["small", "medium", "large"]).optional() }, editable: [], tags: ["embed"], rows: (p) => ({ small: 5, medium: 8, large: 12 })[(p.size as "small") ?? "medium"] });
defineBlock({ name: "Reading", family: "media", oneLine: "A long read that may scroll inside itself", useWhen: "An article, a report or a long note. The only block that scrolls", notFor: "Anything short",
  props: { text: text({ role: "body", maxWords: 20000, rich: true }), size: oneOf(["medium", "large", "fill"]).optional() }, editable: ["text"], tags: ["user-text", "long-read"], rows: (p) => VIEW_ROWS[(p.size as "medium") ?? "large"] });

// Hatchling
defineBlock({ name: "HatchlingChip", family: "hatchling", oneLine: "A hatchling's presence: its name, state and growth marker", useWhen: "Showing who looks after this part of the egg", props: { hatchling: hatchlingRef() }, editable: [], rows: 1 });
defineBlock({ name: "ActivityLine", family: "hatchling", oneLine: "One quiet line of what a hatchling is doing now", useWhen: "A home page, so running work is visible", props: { hatchling: hatchlingRef().optional() }, editable: [], rows: 1 });
defineBlock({ name: "ProposalCard", family: "hatchling", oneLine: "Changes waiting for the user's approval", useWhen: "A home page, so proposals are not missed", props: { limit: number({ min: 1, max: 5 }).optional() }, editable: [], rows: (p) => 1 + ((p.limit as number) ?? 2) * 2 });
defineBlock({ name: "GrowthMarker", family: "hatchling", oneLine: "The small maturity marker of a module or hatchling", useWhen: "Beside the thing it describes", props: { subject: raw(z.string().regex(/^[a-z][a-z0-9_]*$/), "a module id or hatchling id") }, editable: [], rows: 1 });
defineBlock({ name: "Ask", family: "hatchling", oneLine: "A line for asking the hatchling something", useWhen: "A home page where talking to the hatchling is common", props: { placeholder: text({ role: "placeholder" }).optional() }, editable: ["placeholder"], rows: 1 });

// Feedback
defineBlock({ name: "EmptyState", family: "feedback", oneLine: "What shows when there is nothing yet, with one action", useWhen: "A section that starts empty", props: { text: text({ role: "empty" }), label: text({ role: "button" }).optional(), action: action().optional() }, editable: ["text", "label"], rows: 3 });
defineBlock({ name: "Toast", family: "feedback", oneLine: "A short passing message", useWhen: "Never placed on a page by hand. Shown by the app after an action", props: { text: text({ maxWords: 8 }) }, editable: [], rows: 0 });
defineBlock({ name: "Confirm", family: "feedback", oneLine: "A question with a confirming button", useWhen: "An action the user should take on purpose", props: { text: text({ maxWords: 8 }), label: text({ role: "button" }), action: action() }, editable: ["text", "label"], rows: 2 });

// Bound variants need the data model, so they live with the summary blocks that read it.
void bound; void viewRef;
