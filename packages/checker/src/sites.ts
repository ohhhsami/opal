// A website draws what changes on it from Egg's records, and the owner changes those on an Egg page, never in
// the HTML. So a page that is a website and reads a collection needs a page of blocks that shows that collection.
import type { Component, Definition, Page } from "@egg/schema";
import type { Report } from "./types.ts";

const isSite = (page: Page) => (page.components as Component[]).some((c) => c.component === "Embed" && typeof c.site === "string");

/** The collections a page of blocks lists or adds to: a block that names the collection, or a view of it. */
function shown(page: Page, def: Definition): string[] {
  return (page.components as Component[]).flatMap((c) => [
    typeof c.collection === "string" ? c.collection : undefined,
    typeof c.view === "string" ? def.views[c.view]?.collection : undefined,
  ]).filter((id): id is string => !!id);
}

/** Each website page with the collections it reads that no Egg page shows. */
export function siteGaps(def: Definition): { page: Page; collections: string[] }[] {
  const pages = Object.values(def.pages);
  const inEgg = new Set(pages.filter((p) => !isSite(p)).flatMap((p) => shown(p, def)));
  return pages.filter(isSite)
    .map((page) => ({ page, collections: [...new Set(Object.values(page.data).map((q) => q.collection))].filter((id) => def.collections[id] && !inEgg.has(id)) }))
    .filter((g) => g.collections.length);
}

export const siteFix = (def: Definition, page: Page, collections: string[]) => {
  const names = collections.map((id) => def.collections[id]!.name).join(", ");
  return `${page.title} is a website that reads ${names}, and no Opal page shows ${collections.length > 1 ? "them" : "it"}. Add a page of blocks in its module with a CollectionView and a QuickAdd for ${collections.length > 1 ? "each" : "it"}, so the owner changes what the site shows without touching its HTML`;
};

/** A website page that is new or changed, or whose data lost its Egg page in this change, is rejected. What was already so is on the tidy list. */
export function checkSites(def: Definition, base: Definition | undefined, report: Report): void {
  const before = new Set(base ? siteGaps(base).flatMap((g) => g.collections.map((id) => `${g.page.id} ${id}`)) : []);
  for (const { page, collections } of siteGaps(def)) {
    const fresh = collections.filter((id) => !before.has(`${page.id} ${id}`));
    if (fresh.length) report(`pages/${page.id}.json`, "/data", "site-data-page", siteFix(def, page, fresh));
  }
}
