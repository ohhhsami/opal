// Registers the content blocks: text, media, the sheet and the deck.
import { registerBlock } from "../core/registry.ts";
import { Deck, Slide, SpeakerNotes } from "./deck.tsx";
import { Diagram } from "./diagram.tsx";
import { Facts, Lead, Points } from "./delivered.tsx";
import { Bookmark, Embed, FileBlock, ImageBlock } from "./media.tsx";
import { Reading, Text } from "./rich-text.tsx";
import { Sheet } from "./sheet.tsx";
import { BulletList, Callout, Code, Divider, Heading, Quote, Todo, Toggle } from "./text.tsx";

registerBlock("Heading", Heading);
registerBlock("Text", Text);
registerBlock("BulletList", BulletList);
registerBlock("Todo", Todo);
registerBlock("Quote", Quote);
registerBlock("Callout", Callout);
registerBlock("Toggle", Toggle);
registerBlock("Code", Code);
registerBlock("Divider", Divider);
registerBlock("Image", ImageBlock);
registerBlock("File", FileBlock);
registerBlock("Bookmark", Bookmark);
registerBlock("Diagram", Diagram);
registerBlock("Embed", Embed);
registerBlock("Reading", Reading);
registerBlock("Sheet", Sheet);
registerBlock("Deck", Deck);
registerBlock("Slide", Slide);
registerBlock("SpeakerNotes", SpeakerNotes);
registerBlock("Lead", Lead);
registerBlock("Points", Points);
registerBlock("Facts", Facts);

export { EmbedFrame } from "./media.tsx";
export { parseMermaid, renderMermaid } from "./diagram.tsx";
export { RichText } from "./rich-text.tsx";
