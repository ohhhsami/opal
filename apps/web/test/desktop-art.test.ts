import { describe, expect, it } from "vitest";
import type { CatalogItem, Definition, Page } from "@egg/schema";
import { filePresentation, itemPresentation } from "../src/personal/desktop-art.ts";
import { arrangeDesktop, iconHeight, iconWidth } from "../src/personal/desktop-layout.ts";

const file = (title: string, mime?: string): CatalogItem => ({ kind: "file", title, mime, id: "att_source" });
describe("desktop artwork", () => {
  it.each([["plan.pdf","pdf"],["plan.docx","word"],["prices.csv","sheet"],["pitch.pptx","slides"],["index.html","website"],["readme.md","markdown"],["motion.lottie","animation"],["motion.lottie.json","animation"],["cover.webp","image"],["clip.mp4","video"],["sound.mp3","audio"],["app.ts","code"],["bundle.zip","archive"],["object.glb","model"],["book.epub","ebook"],["unknown.bin","file"]])("uses the format of %s", (name, art) => {
    expect(filePresentation(file(name)).art).toBe(art);
  });
  it("uses the native opener's distinction between a site, a file-only page, and a mixed page", () => {
    const pdf = file("Ticket.pdf");
    const pages = { p_item: { id:"p_item",kind:"page",components: [{ id:"root",component:"Page",children:["item"] },{ id:"item",component:"Embed",site:"p_item" }] } as Page };
    const def = { pages } as Definition;
    const resolve = () => itemPresentation({kind:"page", id:"p_item", title:"Trip"}, def, new Map([[pdf.id,pdf]]));
    expect(resolve().label).toBe("Website");
    pages.p_item.components[1] = { id:"item",component:"File",file:pdf.id };
    expect(resolve().art).toBe("pdf");
    pages.p_item.components[0]!.children = ["item","caption"];
    expect(resolve().label).toBe("Page");
  });
});
describe("desktop space", () => {
  it("leaves a clear center on a crowded desktop and keeps an owner's exact placement", () => {
    const items = Array.from({length:360}, (_,i)=>({ ref:String(i) }));
    const positions = { "11":{x:503,y:127} };
    const layout = arrangeDesktop(items,positions,1100);
    expect(layout.get("11")).toEqual(positions["11"]);
    for (const [id,p] of layout) {
      if(id!=="11") expect(p.x+iconWidth < 490 || p.x > 635).toBe(true);
      for(const [other,q] of layout) if(id!==other) expect(Math.abs(p.x-q.x)>=iconWidth || Math.abs(p.y-q.y)>=iconHeight).toBe(true);
    }
    for(const p of arrangeDesktop(items.slice(0,25),{},280).values()) expect(p.x+iconWidth).toBeLessThanOrEqual(280);
  });
});
