// The type a site's file is served with, from its name.
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json", map: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif",
  ico: "image/x-icon", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
  glb: "model/gltf-binary", gltf: "model/gltf+json", wasm: "application/wasm", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", xml: "application/xml", pdf: "application/pdf",
  csv: "text/csv; charset=utf-8", webmanifest: "application/manifest+json", lottie: "application/zip",
};

export const typeOf = (path: string): string => TYPES[/\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? ""] ?? "application/octet-stream";
