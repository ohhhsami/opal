import { curioCovers, publicLink, type Curio } from "@egg/schema";
type Reader = (url: string) => Promise<Response>;
export const matchingArt = (topic: string): Curio[] =>
  curioCovers
    .filter((a) => [a.topic, a.artist, a.title].some((s) => s.toLowerCase().includes(topic.toLowerCase())))
    .map((a) => ({
      kind: "art",
      title: a.title,
      publisher: a.artist + " · The Met",
      url: "https://www.metmuseum.org/art/collection/search/" + a.id,
      image: "/curios/" + a.id + ".webp",
    }));
export async function products(read: Reader, topic: string): Promise<Curio[]> {
  const host = "https://shop.artic.edu",
    query = new URLSearchParams({ q: topic, "resources[type]": "product", "resources[limit]": "6" });
  const [result, cart] = await Promise.all([
    read(host + "/search/suggest.json?" + query).then((r) => r.json()),
    read(host + "/cart.js")
      .then((r) => r.json())
      .catch(() => ({})),
  ]);
  type Product = {
    title: string;
    handle: string;
    image: string;
    price: string;
    available: boolean;
    featured_image?: { width: number; height: number };
  };
  return (result.resources.results.products as Product[]).flatMap((p) => {
    const image = publicLink(p.image),
      url = p.handle && new URL("/products/" + encodeURIComponent(p.handle), host).href;
    if (!url || !image || !p.title || !p.available) return [];
    const value = Number(p.price),
      currency = cart.currency;
    return [
      {
        kind: "product",
        title: p.title,
        url,
        image,
        publisher: "Art Institute of Chicago Shop",
        ...(p.featured_image?.width && p.featured_image.height ? { width: p.featured_image.width, height: p.featured_image.height } : {}),
        ...(p.price != null && Number.isFinite(value) && value >= 0 && /^[A-Z]{3}$/.test(currency) ? { price: value, currency } : {}),
      },
    ];
  });
}
const entities: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(amp|quot|apos|lt|gt);/g, (_, v: string) => entities[v])
    .trim();
export function newsFromFeed(xml: string, topic: string): Curio[] {
  const words = (s: string) =>
    s
      .normalize("NFKC")
      .toLocaleLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const terms = words(topic);
  if (!terms.length) return [];
  return Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi))
    .flatMap(([, body]) => {
      const field = (name: string) =>
        decode(body.match(new RegExp("<" + name + "(?: [^>]*)?>([\\s\\S]*?)</" + name + ">", "i"))?.[1] ?? "");
      const title = field("title"),
        url = publicLink(field("link"));
      const searchable = [
        title,
        field("description").replace(/<[^>]*>/g, ""),
        ...Array.from(body.matchAll(/<category[^>]*>([^<]*)</gi), (m) => decode(m[1])),
      ]
        .join(" ")
        .toLowerCase();
      const tokens = new Set(words(searchable));
      const images = Array.from(body.matchAll(/<media:(?:content|thumbnail)\b([^>]+)>/gi), (m) => ({
        image: publicLink(decode(m[1].match(/\burl="([^"]+)"/i)?.[1] ?? "")),
        width: Number(m[1].match(/\bwidth="(\d+)"/)?.[1] ?? 0),
      }))
        .filter((i) => i.image)
        .sort((a, b) => b.width - a.width);
      if (!title || !url || !images.length || !terms.every((t) => tokens.has(t))) return [];
      const at = Date.parse(field("pubDate"));
      return [
        {
          kind: "story" as const,
          title,
          url,
          image: images[0].image!,
          publisher: "The Guardian",
          ...(Number.isFinite(at) ? { at: new Date(at).toISOString() } : {}),
        },
      ];
    })
    .slice(0, 8);
}
