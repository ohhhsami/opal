import type { Page } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { siteEmbed } from "../src/views/Site.tsx";

const page = (children: string[], extra: Page["components"] = []): Page => ({ id: "p_x", title: "X", components: [{ id: "root", component: "Page", children }, ...extra] } as Page);

describe("a page that is a site", () => {
  it("is a page whose only block is one Embed", () => {
    expect(siteEmbed(page(["e"], [{ id: "e", component: "Embed", html: "<p>x</p>" }]))?.id).toBe("e");
  });
  it("is not a page with anything beside the Embed, or with no Embed", () => {
    expect(siteEmbed(page(["e", "t"], [{ id: "e", component: "Embed", html: "" }, { id: "t", component: "Text", text: "x" }]))).toBeNull();
    expect(siteEmbed(page(["t"], [{ id: "t", component: "Text", text: "x" }]))).toBeNull();
  });
});
