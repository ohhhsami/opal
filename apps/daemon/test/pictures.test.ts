import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IMAGE_MODELS, pictureFromWeb, pictureMade } from "../src/data/pictures.ts";
import { newEgg } from "./fixture.ts";

const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

describe("pictures for a design", () => {
  it("are taken from the web only over https, inside the scope, and only when they are pictures", async () => {
    const egg = await newEgg(false);
    const web = (async () => new Response(png, { headers: { "content-type": "image/png" } })) as typeof fetch;
    const id = await pictureFromWeb(egg, "https://images.example.org/sky.png", ["example.org"], web);
    expect(readFileSync(join(egg.dir, "files", id))).toEqual(Buffer.from(png));
    expect(egg.db.get<{ source: string }>("SELECT source FROM files WHERE id = ?", id)?.source).toBe("https://images.example.org/sky.png");
    await expect(pictureFromWeb(egg, "http://example.org/a.png", true, web)).rejects.toThrow(/https/);
    await expect(pictureFromWeb(egg, "https://127.0.0.1/a.png", true, web)).rejects.toThrow(/https/);
    await expect(pictureFromWeb(egg, "https://elsewhere.net/a.png", ["example.org"], web)).rejects.toThrow(/scope/);
    const page = (async () => new Response("<html>", { headers: { "content-type": "text/html" } })) as typeof fetch;
    await expect(pictureFromWeb(egg, "https://example.org/a", true, page)).rejects.toThrow(/Not a picture/);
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
});
