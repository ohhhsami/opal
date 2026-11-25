// The way around, beside the page: home first, then each module with its pages. Home is the room. A module
// opens on its overview. Hatchlings are not here: they are switched from the blob by the line you talk into.
import { Icon } from "@egg/blocks";
import { moduleHome, type Page, pageModule } from "@egg/schema";
import { go, useStore } from "../state.ts";

const byOrder = (a: Page, b: Page) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0);

export function Rail({ slim }: { slim: boolean }) {
  const definition = useStore((s) => s.definition);
  const nav = useStore((s) => s.nav);
  const pages = Object.values(definition.pages).filter((p) => p.kind !== "record").sort(byOrder);
  const canvas = nav.stage === "open";
  const here = nav.room || canvas ? null : nav.page;
  const atHome = !canvas && (nav.room || !nav.page || !definition.pages[nav.page]);
  const open = (id: string) => go({ room: false, page: id, record: null, stage: "closed", overlay: null });
  const item = (p: Page, label = p.title) => (
    <button type="button" key={p.id} className="rail-item" aria-current={here === p.id ? "page" : undefined} data-rail-page={p.id} data-tip={slim ? label : undefined} onClick={() => open(p.id)}>
      <Icon name={p.icon ?? "file-text"} size={16} /><span>{label}</span>
    </button>
  );
  return (
    <nav className="rail egg-surface" aria-label="Pages" data-slim={slim || undefined} data-tip-side="right">
      <button type="button" className="rail-item" aria-current={atHome ? "page" : undefined} data-tip={slim ? "Home" : undefined} onClick={() => go({ room: true, record: null, stage: "closed", overlay: null })}><Icon name="home" size={16} /><span>Home</span></button>
      {pages.filter((p) => !pageModule(definition, p)).map((p) => item(p))}
      {definition.egg.modules.map((m) => {
        const first = moduleHome(definition, m.id);
        const mine = pages.filter((p) => pageModule(definition, p) === m.id && p.id !== first?.id);
        if (!first) return null;
        return (
          <div className="rail-group" key={m.id}>
            <button type="button" className="rail-name" onClick={() => open(first.id)}>{m.name}</button>
            {item(first, first.kind === "home" ? "Overview" : first.title)}
            {mine.map((p) => item(p))}
          </div>
        );
      })}
    </nav>
  );
}
