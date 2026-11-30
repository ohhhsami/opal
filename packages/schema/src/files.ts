// What a file is, from its name: how it is served and how Egg shows it. Shared by the daemon, which keeps files,
// and the page, which previews them. A format not listed is still kept and offered for download.

/** How a file is shown inside Egg. `other` is a download. */
export const FILE_LOOKS = ["pdf", "word", "sheet", "slides", "image", "video", "audio", "lottie", "html", "markdown", "text", "other"] as const;
export type FileLook = (typeof FILE_LOOKS)[number];

const FORMATS: Record<string, [mime: string, look: FileLook]> = {
  pdf: ["application/pdf", "pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "word"],
  dotx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.template", "word"],
  doc: ["application/msword", "other"],
  odt: ["application/vnd.oasis.opendocument.text", "other"],
  rtf: ["application/rtf", "text"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "sheet"],
  xlsm: ["application/vnd.ms-excel.sheet.macroEnabled.12", "sheet"],
  xls: ["application/vnd.ms-excel", "sheet"],
  ods: ["application/vnd.oasis.opendocument.spreadsheet", "sheet"],
  numbers: ["application/vnd.apple.numbers", "other"],
  csv: ["text/csv", "sheet"],
  tsv: ["text/tab-separated-values", "sheet"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "slides"],
  potx: ["application/vnd.openxmlformats-officedocument.presentationml.template", "slides"],
  ppt: ["application/vnd.ms-powerpoint", "other"],
  odp: ["application/vnd.oasis.opendocument.presentation", "other"],
  key: ["application/vnd.apple.keynote", "other"],
  png: ["image/png", "image"], jpg: ["image/jpeg", "image"], jpeg: ["image/jpeg", "image"], gif: ["image/gif", "image"],
  webp: ["image/webp", "image"], avif: ["image/avif", "image"], svg: ["image/svg+xml", "image"], apng: ["image/apng", "image"],
  bmp: ["image/bmp", "image"], ico: ["image/x-icon", "image"], heic: ["image/heic", "other"], tiff: ["image/tiff", "other"],
  mp4: ["video/mp4", "video"], webm: ["video/webm", "video"], mov: ["video/quicktime", "video"], m4v: ["video/mp4", "video"],
  mp3: ["audio/mpeg", "audio"], wav: ["audio/wav", "audio"], m4a: ["audio/mp4", "audio"], aac: ["audio/aac", "audio"],
  ogg: ["audio/ogg", "audio"], oga: ["audio/ogg", "audio"], flac: ["audio/flac", "audio"], opus: ["audio/opus", "audio"],
  lottie: ["application/zip", "lottie"],
  html: ["text/html", "html"], htm: ["text/html", "html"],
  md: ["text/markdown", "markdown"], markdown: ["text/markdown", "markdown"],
  txt: ["text/plain", "text"], log: ["text/plain", "text"], json: ["application/json", "text"], xml: ["application/xml", "text"],
  yaml: ["text/yaml", "text"], yml: ["text/yaml", "text"], toml: ["text/plain", "text"], ics: ["text/calendar", "text"],
  vcf: ["text/vcard", "text"], srt: ["text/plain", "text"], vtt: ["text/vtt", "text"], tex: ["text/plain", "text"],
  js: ["text/javascript", "text"], mjs: ["text/javascript", "text"], ts: ["text/plain", "text"], tsx: ["text/plain", "text"],
  css: ["text/css", "text"], py: ["text/plain", "text"], sql: ["text/plain", "text"], sh: ["text/plain", "text"],
  zip: ["application/zip", "other"], epub: ["application/epub+zip", "other"], glb: ["model/gltf-binary", "other"],
  ttf: ["font/ttf", "other"], otf: ["font/otf", "other"], woff2: ["font/woff2", "other"],
};

/** The lower-case extension, without the dot. */
export const extensionOf = (name: string): string => /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase() ?? "";

export const mimeOf = (name: string): string => FORMATS[extensionOf(name)]?.[0] ?? "application/octet-stream";

/** A Lottie animation is JSON with a version, frame rate and layers; any other JSON is text. */
const lottieJson = (name: string, mime?: string | null) => extensionOf(name) === "json" && /lottie/i.test(name + (mime ?? ""));

export function lookOf(name: string, mime?: string | null): FileLook {
  if (lottieJson(name, mime)) return "lottie";
  const known = FORMATS[extensionOf(name)]?.[1];
  if (known) return known;
  const m = mime ?? "";
  if (m === "application/pdf") return "pdf";
  for (const look of ["image", "video", "audio"] as const) if (m.startsWith(`${look}/`)) return look;
  if (m.startsWith("text/")) return "text";
  return "other";
}

/** Formats a hatchling can turn an HTML file into with the render tool. */
export const RENDER_FORMATS = ["pdf", "png", "mp4", "webm", "gif"] as const;
export type RenderFormat = (typeof RENDER_FORMATS)[number];
