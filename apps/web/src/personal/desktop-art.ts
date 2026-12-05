import { extensionOf, lookOf, type CatalogItem, type Definition } from "@egg/schema";
import { siteEmbed } from "../views/Site.tsx";

export const illustrations = {
  folder: "Folder", file: "File", pdf: "PDF", word: "Document", sheet: "Spreadsheet", slides: "Presentation",
  image: "Image", video: "Video", audio: "Audio", animation: "Lottie animation", website: "Website",
  markdown: "Markdown", archive: "Archive", code: "Source code", diagram: "Diagram", model: "3D model",
  ebook: "E-book", data: "Data", chart: "Chart",
} as const;
export type Artwork = keyof typeof illustrations;
export const artworkUrl = (art: Artwork) => "/desktop-icons/" + art + ".webp";
export const isArtwork = (id: string): id is Artwork => Object.hasOwn(illustrations, id);

type Presentation = { art: Artwork; label: string; preview?: string };
const show = (art: Artwork, label: string = illustrations[art]): Presentation => ({ art, label });
const extra: Record<string, Artwork> = {
  doc: "word", odt: "word", rtf: "word", numbers: "sheet", ppt: "slides", odp: "slides", key: "slides",
  heic: "image", tiff: "image", zip: "archive", glb: "model", epub: "ebook",
  json: "data", yaml: "data", yml: "data", toml: "data", xml: "data",
  js: "code", mjs: "code", ts: "code", tsx: "code", css: "code", py: "code", sql: "code", sh: "code",
};
export function filePresentation(file: CatalogItem): Presentation {
  const look = lookOf(file.title, file.mime);
  const ext = extensionOf(file.title);
  if (look === "image") return { ...show("image"), preview: "/api/files/" + encodeURIComponent(file.id) };
  if (look === "lottie") return show("animation");
  if (look === "html" || file.mime === "text/html") return show("website");
  if (look === "markdown") return show("markdown");
  if (extra[ext]) return show(extra[ext]);
  if (look === "text") return show("file", "Text file");
  return look === "other" ? show("file", ext ? ext.toUpperCase() + " file" : "File") : show(look);
}

export function itemPresentation(item: CatalogItem, def: Definition, files: Map<string, CatalogItem>): Presentation {
  if (item.kind === "file") return filePresentation(item);
  if (item.kind === "page") {
    const page = def.pages[item.id];
    if (!page) return show("file", "Page");
    const embed = siteEmbed(page);
    if (embed?.component === "Embed") return show("website");
    if (embed?.component === "File") {
      const file = files.get(String(embed.file));
      return file ? filePresentation(file) : show("file");
    }
    if (page.kind === "sheet") return show("sheet");
    if (page.kind === "deck") return show("slides");
    if (page.kind === "folder") return show("folder");
    const root = page.components.find(c => c.id === "root");
    const children = root?.children;
    const child = Array.isArray(children) && children.length === 1 ? page.components.find(c => c.id === children[0]) : root;
    const blockArt: Record<string, Artwork> = { Chart: "chart", Diagram: "diagram", Image: "image", Sheet: "sheet", Deck: "slides", Text: "word", FolderView: "folder" };
    const art = child && blockArt[child.component];
    return art ? show(art) : show("word", "Page");
  }
  if (item.kind === "view") return show(def.views[item.id]?.layout === "chart" ? "chart" : "data", "Saved view");
  if (item.kind === "record") return show("data", "Record");
  if (item.kind === "curio") return { ...show("image", "Curio"), preview: item.preview };
  if (item.kind === "publication") {
    if (item.publishedKind === "site") return show("website");
    return show("word", item.publishedKind === "document" ? "Published document" : "Publication");
  }
  return show("word", "Conversation");
}
