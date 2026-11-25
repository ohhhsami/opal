// The way around, beside the page: home first, then each module with its pages, then the hatchlings. Home is
// the room. A module opens on its overview. A hatchling's name talks to it, and its glyph shows how it has grown.
import { Icon, StageGlyph } from "@egg/blocks";
import { moduleHome, type Page, pageModule } from "@egg/schema";
import { go, talkTo, useStore } from "../state.ts";

const KIND: Record<string, string> = { first: "Hatchling", keeper: "Keeper", tidier: "Tidier", analyst: "Analyst", reviewer: "Reviewer", grounder: "Grounder", researcher: "Researcher" };
const byOrder = (a: Page, b: Page) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0);

export function Rail({ slim }: { slim: boolean }) {
  const definition = useStore((s) => s.definition);
  const nav = useStore((s) => s.nav);
  const growth = useStore((s) => s.growth);
  const running = useStore((s) => s.running);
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
  const hatchlings = Object.values(definition.hatchlings);
  const busy = (id: string) => ["queued", "running", "checking", "waiting"].includes(running[id] ?? "");
  const talking = (id: string) => nav.chat && (nav.to ?? "h_first") === id;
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
            <button type="button" className="rail-name" onClick={() => open(first.id)} onContextMenu={(e) => { e.preventDefault(); go({ overlay: "module", subject: m.id }); }}>{m.name}</button>
            {item(first, first.kind === "home" ? "Overview" : first.title)}
            {mine.map((p) => item(p))}
          </div>
        );
      })}
      {hatchlings.length > 0 && (
        <div className="rail-group">
          <span className="rail-name">Hatchlings</span>
          {hatchlings.map((h) => {
            const name = h.name ?? KIND[h.kind] ?? "Hatchling";
            return (
              <div className="rail-pair" key={h.id}>
                <button type="button" className="rail-item" aria-current={talking(h.id) ? "true" : undefined} data-busy={busy(h.id) || undefined} data-tip={slim ? name : undefined} onClick={() => talkTo(h.id)}>
                  <Icon name="bird" size={16} /><span>{name}</span>
                </button>
                <button type="button" className="rail-item rail-glyph" aria-label="Growth" data-busy={busy(h.id) || undefined} onClick={() => go({ overlay: "growth", subject: h.id })}><StageGlyph stage={growth[h.id]?.stage ?? "egg"} size={16} dot={growth[h.id]?.fresh} /></button>
              </div>
            );
          })}
        </div>
      )}
    </nav>
  );
}
