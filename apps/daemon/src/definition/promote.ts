// From canvas to app: a card is already in the app's own format, so promoting it is an ordinary definition change.
import { checkFiles } from "@egg/checker";
import { type Card, type Component, homePage, newId, orderBetween, type Page, serialise, shortId, slug, type View } from "@egg/schema";
import type { Egg } from "../egg.ts";

type Built = { components: Component[]; data: Page["data"]; files: { path: string; content: string }[]; title: string };

function build(egg: Egg, card: Card): Built {
  const c = card.content;
  const id = `k_${shortId(5)}`;
  const title = c.title ?? "Card";
  const files: Built["files"] = [];
  switch (card.kind) {
    case "view": case "table": {
      let viewId = typeof c.view === "string" ? c.view : undefined;
      if (!viewId) {
        const spec: View | undefined = typeof c.view === "object" ? c.view : c.query ? { id: "", collection: c.query.collection, layout: "table", fields: c.fields ?? [], filter: c.query.filter ?? null, sort: c.query.sort, layouts: {} } : undefined;
        if (!spec) throw new Error("This card has no data in the workspace to keep");
        const col = egg.definition.collections[spec.collection];
        if (!col) throw new Error("Its collection is gone");
        viewId = `v_${slug(title)}_${shortId(4)}`;
        const fields = spec.fields.length ? spec.fields : col.fields.filter((f) => !f.hidden).slice(0, 5).map((f) => f.id);
        files.push({ path: `views/${viewId}.json`, content: serialise({ ...spec, id: viewId, name: title.slice(0, 40), fields }) });
      }
      return { components: [{ id, component: "CollectionView", view: viewId, size: "medium" }], data: {}, files, title };
    }
    case "chart": {
      if (!c.query?.aggregate || !c.query.group) throw new Error("This chart has no data in the workspace to keep");
      const name = `q${shortId(5)}`;
      return { components: [{ id, component: "Chart", data: { "@path": `/data/${name}` }, kind: c.chart ?? "bar", ...(c.target !== undefined ? { target: c.target } : {}), ...(c.title ? { label: c.title.split(/\s+/).slice(0, 3).join(" ") } : {}) }], data: { [name]: c.query }, files, title };
    }
    case "diagram": return { components: [{ id, component: "Diagram", mermaid: c.mermaid ?? "", size: "medium" }], data: {}, files, title };
    case "note": return { components: [{ id, component: "Text", text: c.text ?? "" }], data: {}, files, title };
    case "image": {
      // Frames are kept as a grid of pictures, in their order.
      if (!c.frames?.length) return { components: [{ id, component: "Image", src: c.url ?? "" }], data: {}, files, title };
      const pics = c.frames.map((f, i) => ({ id: `${id}_${i}`, component: "Image", src: f.url }));
      return { components: [{ id, component: "Grid", children: pics.map((p) => p.id), columns: String(Math.max(2, Math.min(3, pics.length))) }, ...pics], data: {}, files, title };
    }
    case "embed": return { components: [{ id, component: "Embed", html: c.html ?? "", size: "medium" }], data: {}, files, title };
    case "file": return { components: [{ id, component: "File", file: c.file ?? "", ...(c.title ? { label: c.title.split(/\s+/).slice(0, 4).join(" ") } : {}), size: "large" }], data: {}, files, title };
    default: throw new Error("This card cannot be kept");
  }
}

/** Adds the card to a page, or makes a new page from it when the target is "new" or the page has no room. */
export async function promoteCard(egg: Egg, card: Card, target: string): Promise<{ page: string }> {
  const def = egg.definition;
  const built = build(egg, card);
  const home = homePage(def);
  const page = target === "home" ? home : def.pages[target];
  const attempt = async (next: Page) => {
    const changes = [...built.files, { path: `pages/${next.id}.json`, content: serialise(next) }];
    const files = { ...egg.store.files };
    for (const ch of changes) files[ch.path] = ch.content;
    if (checkFiles(files, { author: "user", base: def }).errors.length) return false;
    await egg.store.userEdit(changes, `Keep ${built.title}`);
    return true;
  };
  if (page && target !== "new") {
    const root = page.components.find((c) => c.id === "root") as Component | undefined;
    if (root) {
      const next: Page = { ...page, data: { ...page.data, ...built.data }, components: [...page.components.map((c) => (c.id === "root" ? { ...c, children: [...((c as Component).children as string[]), built.components[0]!.id] } : c)), ...built.components] };
      if (await attempt(next)) return { page: page.id };
    }
  }
  // No room there: a page fits its panel, so the card becomes a page of its own.
  const siblings = Object.values(def.pages).filter((p) => p.parent === (home?.id ?? null)).map((p) => p.order).sort();
  const id = `p_${slug(built.title)}_${shortId(4)}`;
  const fresh: Page = { id, title: built.title.slice(0, 40), parent: home?.id ?? null, order: orderBetween(siblings.at(-1) ?? null, null), kind: "page", data: built.data, components: [{ id: "root", component: "Page", children: [built.components[0]!.id] }, ...built.components] };
  if (!(await attempt(fresh))) throw new Error("This card cannot be kept as it is");
  void newId;
  return { page: id };
}
