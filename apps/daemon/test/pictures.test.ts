import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { askPicture, pictureText } from "../src/data/picture-ask.ts";
import { pageImage, searchPictures } from "../src/data/picture-search.ts";
import { IMAGE_MODELS, pictureFromWeb, pictureMade } from "../src/data/pictures.ts";
import { newEgg } from "./fixture.ts";

const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
const picture = (async () => new Response(png, { headers: { "content-type": "image/png" } })) as typeof fetch;

describe("pictures for a design", () => {
  it("are taken from the web only over https, inside the scope, and only when they are pictures", async () => {
    const egg = await newEgg(false);
    const id = await pictureFromWeb(egg, "https://images.example.org/sky.png", ["example.org"], picture);
    expect(readFileSync(join(egg.dir, "files", id))).toEqual(Buffer.from(png));
    expect(egg.db.get<{ source: string }>("SELECT source FROM files WHERE id = ?", id)?.source).toBe("https://images.example.org/sky.png");
    await expect(pictureFromWeb(egg, "http://example.org/a.png", true, picture)).rejects.toThrow(/https/);
    await expect(pictureFromWeb(egg, "https://127.0.0.1/a.png", true, picture)).rejects.toThrow(/https/);
    await expect(pictureFromWeb(egg, "https://elsewhere.net/a.png", ["example.org"], picture)).rejects.toThrow(/scope/);
    const page = (async () => new Response("<html>", { headers: { "content-type": "text/html" } })) as typeof fetch;
    await expect(pictureFromWeb(egg, "https://example.org/a", true, page)).rejects.toThrow(/names no picture/);
  });

  it("take the picture a page offers for itself, or its logo, and never one on this computer", async () => {
    const html = `<html><head><meta property="og:image" content="/share.jpg"><link rel="icon" type="image/svg+xml" href="https://cdn.example.org/mark.svg"><link rel="apple-touch-icon" href="/touch.png"></head><body><img class="site-logo" src="/logo.png"></body></html>`;
    expect(pageImage(html, "https://example.org/about")).toBe("https://example.org/share.jpg");
    expect(pageImage(html, "https://example.org/about", "logo")).toBe("https://cdn.example.org/mark.svg");
    expect(pageImage(`<img alt="Supplier A logo" src="//example.org/l.png">`, "https://example.org/", "logo")).toBe("https://example.org/l.png");
    expect(pageImage(`<meta property="og:image" content="http://example.org/x.jpg">`, "https://example.org/")).toBeNull();

    const egg = await newEgg(false);
    const asked: string[] = [];
    const web = (async (url: string) => {
      asked.push(url);
      return url.endsWith("/a") ? new Response(`<meta property="og:image" content="https://localhost/x.png">`, { headers: { "content-type": "text/html" } }) : new Response(html, { headers: { "content-type": "text/html" } });
    }) as typeof fetch;
    await expect(pictureFromWeb(egg, "https://example.org/a", true, web)).rejects.toThrow(/https/);
    // A page that answers a page again is not followed further.
    await expect(pictureFromWeb(egg, "https://example.org/b", true, web)).rejects.toThrow(/Not a picture/);
    expect(asked).toEqual(["https://example.org/a", "https://example.org/b", "https://example.org/share.jpg"]);
  });

  it("are found in two open libraries, taken in turn, with their page and credit", async () => {
    const asked: string[] = [];
    const web = (async (url: string, init?: RequestInit) => {
      asked.push(url);
      expect(new Headers(init?.headers).get("user-agent")).toMatch(/^Opal\//);
      if (url.includes("wikimedia")) return Response.json({ query: { pages: [
        { title: "File:Kyoto temple.jpg", index: 1, imageinfo: [{ url: "https://upload.wikimedia.org/a.jpg", thumburl: "https://upload.wikimedia.org/thumb/a.jpg", mime: "image/jpeg", width: 4000, height: 3000, descriptionurl: "https://commons.wikimedia.org/wiki/File:a.jpg", extmetadata: { Artist: { value: "<a>Ana</a>" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] },
        { title: "File:Tiny.png", index: 2, imageinfo: [{ url: "https://upload.wikimedia.org/t.png", mime: "image/png", width: 40, height: 40, descriptionurl: "https://commons.wikimedia.org/wiki/File:t.png" }] },
      ] } });
      return Response.json({ results: [{ url: "https://live.example.org/b.jpg", title: "Gate", foreign_landing_url: "https://flickr.example.org/b", creator: "Bo", license: "by", license_version: "2.0", width: 1024, height: 681 }] });
    }) as typeof fetch;
    const found = await searchPictures("kyoto temple", "any", web);
    expect(found.map((f) => f.url)).toEqual(["https://upload.wikimedia.org/thumb/a.jpg", "https://live.example.org/b.jpg"]);
    expect(found[0]).toMatchObject({ page: "https://commons.wikimedia.org/wiki/File:a.jpg", credit: "Ana, CC BY-SA 4.0", title: "Kyoto temple" });
    expect(found[1]!.credit).toBe("Bo, CC BY 2.0");
    asked.length = 0;
    await searchPictures("sample", "logo", web);
    expect(asked).toHaveLength(1);
    expect(new URL(asked[0]!).searchParams.get("gsrsearch")).toBe("sample logo filetype:drawing");
  });

  it("are kept at once from a search for the drawer, with the page as the source", async () => {
    const egg = await newEgg(false);
    const web = (async (url: string) => {
      if (url.includes("commons.wikimedia.org/w/api")) return Response.json({ query: { pages: [{ title: "File:Gone.jpg", index: 1, imageinfo: [{ url: "https://upload.wikimedia.org/gone.jpg", mime: "image/jpeg", width: 900, height: 600, descriptionurl: "https://commons.wikimedia.org/wiki/File:Gone.jpg" }] }, { title: "File:Sky.png", index: 2, imageinfo: [{ url: "https://upload.wikimedia.org/sky.png", mime: "image/png", width: 900, height: 600, descriptionurl: "https://commons.wikimedia.org/wiki/File:Sky.png" }] }] } });
      if (url.includes("openverse")) return Response.json({ results: [] });
      if (url.endsWith("gone.jpg")) return new Response("", { status: 404 });
      return picture(url);
    }) as typeof fetch;
    const kept = await askPicture({ egg, keys: {}, fetcher: web }, { search: "sky", keep: true });
    expect(kept).toMatchObject({ source: "https://commons.wikimedia.org/wiki/File:Sky.png" });
    expect(pictureText(kept)).toMatch(/^Kept: file_/);
    const listed = await askPicture({ egg, keys: {}, fetcher: web }, { search: "sky" });
    expect(pictureText(listed)).toMatch(/Found 2[\s\S]*Sky \(900x600\)[\s\S]*page https:\/\/commons/);
  });

  it("are made with the owner's key, falling back to the model before when one is not available", async () => {
    const egg = await newEgg(false);
    const asked: string[] = [];
    const openai = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init!.body)) as { model: string; output_format: string };
      asked.push(`${body.model}:${body.output_format}`);
      if (body.model === IMAGE_MODELS[0]) return new Response(JSON.stringify({ error: { message: "The model does not exist" } }), { status: 404 });
      return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from("<svg/>").toString("base64") }] }));
    }) as typeof fetch;
    const id = await pictureMade(egg, "A calm night sky", "vector", "sk-test", openai);
    expect(asked).toEqual([`${IMAGE_MODELS[0]}:svg`, `${IMAGE_MODELS[1]}:svg`]);
    expect(egg.db.get<{ mime: string }>("SELECT mime FROM files WHERE id = ?", id)?.mime).toBe("image/svg+xml");
    await expect(pictureMade(egg, "x", "photo", undefined, openai)).rejects.toThrow(/No image model/);
  });

  it("draw a logo as a clear PNG when SVG is refused, and follow earlier pictures for a story", async () => {
    const egg = await newEgg(false);
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const openai = (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init!.body)) as Record<string, unknown>;
      calls.push({ url, body });
      if (body.output_format === "svg") return Response.json({ error: { message: "SVG output requires project access" } }, { status: 403 });
      return Response.json({ data: [{ b64_json: Buffer.from(png).toString("base64") }] });
    }) as typeof fetch;
    const logo = await pictureMade(egg, 'A fox for "Kit"', "logo", "sk-test", openai);
    expect(calls.map((c) => `${c.body.output_format}:${c.body.size}:${c.body.background ?? ""}`)).toEqual(["svg:1024x1024:", "png:1024x1024:transparent"]);
    expect(String(calls[1]!.body.prompt)).toMatch(/A logo/);
    expect(egg.db.get<{ mime: string; source: string }>("SELECT mime, source FROM files WHERE id = ?", logo)).toMatchObject({ mime: "image/png", source: `made by ${IMAGE_MODELS[0]}: A fox for "Kit"` });

    calls.length = 0;
    await pictureMade(egg, "Kit finds the lantern", "story", "sk-test", openai, { like: [logo], shape: "tall" });
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/images/edits");
    expect(calls[0]!.body).toMatchObject({ size: "1024x1536", output_format: "webp", images: [{ image_url: `data:image/png;base64,${Buffer.from(png).toString("base64")}` }] });
    expect(String(calls[0]!.body.prompt)).toMatch(/reference pictures[\s\S]*picture-book/);
    await expect(pictureMade(egg, "x", "story", "sk-test", openai, { like: ["file_missing"] })).rejects.toThrow(/No picture/);
  });
});
