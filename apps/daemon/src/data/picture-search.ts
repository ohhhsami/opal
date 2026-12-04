// Finding a picture of a real thing (plan/31-pictures.md): two open libraries searched by words, and a page's
// own picture or logo taken from its markup. Nothing here saves; `pictures.ts` keeps the one chosen.

export type Found = { url: string; title: string; page: string; credit: string; width: number; height: number; svg?: boolean };
export type Want = "any" | "logo";

/** Wikimedia asks every client to name itself. A generic name: nothing about the owner leaves this computer. */
export const USER_AGENT = "Opal/0.1 (personal app)";
const TIMEOUT = 15_000;

const plain = (s: unknown): string => String(s ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

type CommonsPage = { title: string; imageinfo?: { url: string; thumburl?: string; mime: string; width: number; height: number; descriptionurl: string; extmetadata?: Record<string, { value?: string }> }[] };

/** Wikimedia Commons: places, things, artworks, people's work, and most brands' logos as SVG. */
async function commons(words: string, want: Want, fetcher: typeof fetch): Promise<Found[]> {
  const q = want === "logo" ? `${words} logo filetype:drawing` : `${words} filetype:bitmap|drawing`;
  const u = new URL("https://commons.wikimedia.org/w/api.php");
  for (const [k, v] of Object.entries({ action: "query", format: "json", formatversion: "2", generator: "search", gsrsearch: q, gsrnamespace: "6", gsrlimit: "8", prop: "imageinfo", iiprop: "url|mime|size|extmetadata", iiextmetadatafilter: "LicenseShortName|Artist", iiurlwidth: "1600" })) u.searchParams.set(k, v);
  const res = await fetcher(u.toString(), { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) return [];
  const body = await res.json().catch(() => ({})) as { query?: { pages?: (CommonsPage & { index?: number })[] } };
  return (body.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap((p) => {
    const i = p.imageinfo?.[0];
    if (!i || !/^image\//.test(i.mime)) return [];
    const svg = i.mime === "image/svg+xml";
    const meta = i.extmetadata ?? {};
    const by = plain(meta.Artist?.value);
    // An SVG is kept as drawn; a photograph is taken at a width a panel needs.
    return [{ url: svg ? i.url : i.thumburl ?? i.url, title: plain(p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "")), page: i.descriptionurl, credit: [by, plain(meta.LicenseShortName?.value)].filter(Boolean).join(", "), width: i.width, height: i.height, ...(svg ? { svg } : {}) }];
  });
}

type OpenverseHit = { url: string; title?: string; foreign_landing_url?: string; creator?: string; license?: string; license_version?: string; width?: number; height?: number; mature?: boolean };

/** Openverse: openly licensed photographs and illustrations from many collections. */
async function openverse(words: string, fetcher: typeof fetch): Promise<Found[]> {
  const u = new URL("https://api.openverse.org/v1/images/");
  u.searchParams.set("q", words);
  u.searchParams.set("page_size", "8");
  u.searchParams.set("mature", "false");
  const res = await fetcher(u.toString(), { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) return [];
  const body = await res.json().catch(() => ({})) as { results?: OpenverseHit[] };
  return (body.results ?? []).filter((r) => r.url?.startsWith("https://") && !r.mature).map((r) => ({
    url: r.url, title: plain(r.title) || words, page: r.foreign_landing_url ?? r.url,
    credit: [plain(r.creator), r.license ? `CC ${r.license.toUpperCase()} ${r.license_version ?? ""}`.trim() : ""].filter(Boolean).join(", "),
    width: r.width ?? 0, height: r.height ?? 0,
  }));
}

/** Pictures of a real thing, best first: both libraries, taken in turn, without repeats. A logo is looked for on Commons only. */
export async function searchPictures(words: string, want: Want = "any", fetcher: typeof fetch = fetch): Promise<Found[]> {
  const q = words.trim().slice(0, 200);
  if (!q) return [];
  const [a, b] = await Promise.all([commons(q, want, fetcher).catch(() => []), want === "logo" ? Promise.resolve([]) : openverse(q, fetcher).catch(() => [])]);
  const out: Found[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < Math.max(a.length, b.length); i++) for (const f of [a[i], b[i]]) if (f && !seen.has(f.url) && (f.svg || f.width >= 400 || !f.width)) { seen.add(f.url); out.push(f); }
  return out.slice(0, 8);
}

/** Attributes of every tag of one name, as plain records. Enough for the head of a page; not a parser. */
function tags(html: string, name: string): Record<string, string>[] {
  return [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, "gi"))].map((m) => Object.fromEntries([...m[1]!.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)].map((x) => [x[1]!.toLowerCase(), (x[3] ?? x[4] ?? x[5] ?? "").replace(/&amp;/g, "&")])));
}

/**
 * The picture a page offers for itself. For a logo: its SVG icon, a large touch icon, or an image named logo.
 * Otherwise its share picture. Returns an absolute address, or null.
 */
export function pageImage(html: string, base: string, want: Want = "any"): string | null {
  const head = html.slice(0, 400_000);
  const metas = tags(head, "meta");
  const meta = (k: string) => metas.find((m) => (m.property ?? m.name)?.toLowerCase() === k)?.content;
  const links = tags(head, "link");
  const icon = (test: (l: Record<string, string>) => boolean) => links.find((l) => /\bicon\b/i.test(l.rel ?? "") && test(l))?.href;
  const logoImg = tags(head, "img").find((i) => /logo/i.test(`${i.class ?? ""} ${i.id ?? ""} ${i.alt ?? ""} ${i.src ?? ""}`))?.src;
  const picks = want === "logo"
    ? [icon((l) => /svg/i.test(`${l.type ?? ""} ${l.href ?? ""}`)), logoImg, links.find((l) => /apple-touch-icon/i.test(l.rel ?? ""))?.href, icon((l) => Number((l.sizes ?? "").split("x")[0]) >= 128), meta("og:logo")]
    : [meta("og:image:secure_url"), meta("og:image"), meta("twitter:image"), meta("twitter:image:src"), links.find((l) => /image_src/i.test(l.rel ?? ""))?.href, logoImg];
  for (const p of picks) {
    if (!p || p.startsWith("data:")) continue;
    try { const u = new URL(p, base); if (u.protocol === "https:") return u.toString(); } catch { /* the next one */ }
  }
  return null;
}
