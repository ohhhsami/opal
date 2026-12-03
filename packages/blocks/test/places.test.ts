import type { Component } from "@egg/schema";
import { embedBridge, htmlText, READ_PAGE, seenSections } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { pathTo, placesOf } from "../src/defs/index.ts";

const page = [
  { id: "root", component: "Page", children: ["tabs", "embed"] },
  { id: "tabs", component: "Tabs", tabs: [{ label: "Plan", child: "plan" }, { label: "Notes", child: "notes" }] },
  { id: "plan", component: "Section", title: "This week", children: ["facts", "drawer"] },
  { id: "facts", component: "Facts", items: [{ label: "Budget", value: "4,200 euros" }] },
  { id: "drawer", component: "Drawer", label: "Details", child: "deep" },
  { id: "deep", component: "Callout", text: "Book the ferry before Friday." },
  { id: "notes", component: "Reading", text: "# Packing\n\nBring the *blue* tent and [the map](https://example.com)." },
  { id: "embed", component: "Embed", site: "p_trip" },
] as Component[];

describe("the places on a surface", () => {
  it("names every tab, section, fact and line, with the way to it", () => {
    const places = placesOf(page);
    const by = (title: string) => places.find((p) => p.title === title);
    expect(by("Notes")).toMatchObject({ block: "notes", nav: true, trail: [] });
    expect(by("This week")).toMatchObject({ block: "plan", nav: true, trail: ["Plan"] });
    expect(by("Budget")).toMatchObject({ block: "facts", text: "4,200 euros", trail: ["Plan", "This week"] });
    expect(by("Book the ferry before Friday.")).toMatchObject({ block: "deep", trail: ["Plan", "This week", "Details"] });
    const reading = places.find((p) => p.block === "notes" && !p.nav)!;
    expect(`${reading.title} ${reading.text}`).toContain("Bring the blue tent and the map.");
    expect(places.find((p) => p.component === "Embed")).toMatchObject({ site: "p_trip" });
    // A placeholder is not content, and a block that is not there is passed over.
    expect(placesOf([{ id: "root", component: "Page", children: ["gone", "ask"] }, { id: "ask", component: "Ask", placeholder: "Ask anything" }] as Component[])).toEqual([]);
  });

  it("finds the chain of blocks down to one, so what hides it can open", () => {
    expect(pathTo(page, "deep")).toEqual(["root", "tabs", "plan", "drawer", "deep"]);
    expect(pathTo(page, "nowhere")).toEqual(["nowhere"]);
  });
});

describe("the text of an HTML page", () => {
  it("is cut at its headings, without scripts, styles or tags", () => {
    const read = htmlText("<html><head><title>Tide &amp; Time</title><style>h1{color:red}</style></head><body><p>Intro</p><h1>High <em>water</em></h1><p>At noon&nbsp;sharp</p><img alt='Harbour wall'><script>var secret=1</script><h2>Low water</h2></body></html>");
    expect(read).toEqual({ title: "Tide & Time", scripted: true, sections: [{ head: "", text: "Intro" }, { head: "High water", text: "At noon sharp Harbour wall" }, { head: "Low water", text: "" }] });
    expect(htmlText("Just words").sections).toEqual([{ head: "", text: "Just words" }]);
  });

  it("takes a shown page's own account of itself, cut at the headings it names", () => {
    expect(seenSections({ file: "", title: "", heads: ["Menu", "Missing", "Drinks"], text: "Home  Menu Knots Drinks Flat white" })).toEqual([{ head: "", text: "Home" }, { head: "Menu", text: "Knots" }, { head: "Drinks", text: "Flat white" }]);
  });

  it("carries a bridge that parses, with the reader inside it", () => {
    const script = embedBridge({ a: 1 }).replace(/^<script>|<\/script>$/g, "");
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain("egg:content");
    expect(() => new Function(`return (${READ_PAGE})`)).not.toThrow();
  });
});
