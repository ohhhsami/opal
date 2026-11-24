// The way around, beside the page: home first, then each module with its pages, then the hatchlings. It is
// always there, so nothing is ever reached by going out to the room first.
import { Icon, StageGlyph } from "@egg/blocks";
import { homePage, type Page } from "@egg/schema";
import { go, useStore } from "../state.ts";

const KIND: Record<string, string> = { first: "Hatchling", tidier: "Tidier", analyst: "Analyst", reviewer: "Reviewer", grounder: "Grounder", researcher: "Researcher" };
const byOrder = (a: Page, b: Page) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0);

export function Rail({ slim }: { slim: boolean }) {
  const definition = useStore((s) => s.definition);
  const nav = useStore((s) => s.nav);
  const growth = useStore((s) => s.growth);
  const running = useStore((s) => s.running);
  const home = homePage(definition);
  const pages = Object.values(definition.pages).filter((p) => p.kind !== "record" && p.id !== home?.id).sort(byOrder);
  const here = nav.room || nav.stage === "open" ? null : nav.page ?? home?.id ?? null;
  const open = (id: string) => go({ room: false, page: id, record: null, stage: "closed", overlay: null });
  const item = (p: Page, label = p.title) => (
    <button type="button" key={p.id} className="rail-item" aria-current={here === p.id ? "page" : undefined} data-rail-page={p.id} data-tip={slim ? label : undefined} onClick={() => open(p.id)}>
      <Icon name={p.icon ?? "file-text"} size={16} /><span>{label}</span>
    </button>
  );
  const hatchlings = Object.values(definition.hatchlings);
  const busy = (id: string) => ["queued", "running", "checking", "waiting"].includes(running[id] ?? "");
  return (
    <nav className="rail egg-surface" aria-label="Pages" data-slim={slim || undefined}>
      {home && item(home, "Home")}
      {pages.filter((p) => !p.module).map((p) => item(p))}
      {definition.egg.modules.map((m) => {
        const mine = pages.filter((p) => p.module === m.id);
        if (!mine.length) return null;
        return <div className="rail-group" key={m.id}><span className="rail-name">{m.name}</span>{mine.map((p) => item(p))}</div>;
      })}
      {hatchlings.length > 0 && (
        <div className="rail-group">
          <span className="rail-name">Hatchlings</span>
          {hatchlings.map((h) => (
            <button type="button" key={h.id} className="rail-item" data-busy={busy(h.id) || undefined} data-tip={slim ? h.name ?? KIND[h.kind] ?? "Hatchling" : undefined} onClick={() => go({ overlay: "growth", subject: h.id })}>
              <StageGlyph stage={growth[h.id]?.stage ?? "egg"} size={16} dot={growth[h.id]?.fresh} /><span>{h.name ?? KIND[h.kind] ?? "Hatchling"}</span>
            </button>
          ))}
        </div>
      )}
      <button type="button" className="rail-item rail-room" aria-current={nav.room ? "page" : undefined} data-tip={slim ? "Room" : undefined} onClick={() => go({ room: true, record: null, stage: "closed" })}><Icon name="box" size={16} /><span>Room</span></button>
    </nav>
  );
}
