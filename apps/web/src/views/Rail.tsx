// The way around, beside the page: home first, then growth, then what is pinned, then each module with its pages. Home is the
// room. Growth opens how the whole egg is growing, and from there each module and hatchling. A module opens on its overview. Hatchlings are not here: they are switched from the blob by the line you
// talk into. Any page, and any one record, can be pinned to the top, by the owner or, for a few, by a hatchling.
import { Icon, StageGlyph, useEgg } from "@egg/blocks";
import { moduleHome, type Page, pageModule, type Pin } from "@egg/schema";
import { type ReactNode, useEffect, useRef } from "react";
import { post } from "../api.ts";
import { setPin } from "../pins.ts";
import { go, useStore } from "../state.ts";
import { lookOf } from "./Look.tsx";
import { goTo, leave, turn, usePublishing } from "./published/store.ts";

/** A rail longer than the window scrolls. This marks which of its ends have more beyond them, so those ends fade. */
function useEnds() {
  const ref = useRef<HTMLElement>(null);
  const mark = () => {
    const el = ref.current;
    el?.toggleAttribute("data-above", el.scrollTop > 1);
    el?.toggleAttribute("data-below", el.scrollTop + el.clientHeight < el.scrollHeight - 1);
  };
  // What it lists changes with a render; how much of it fits changes with the window.
  useEffect(mark);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seen = new ResizeObserver(mark);
    seen.observe(el);
    el.addEventListener("scroll", mark, { passive: true });
    return () => { seen.disconnect(); el.removeEventListener("scroll", mark); };
  }, []);
  return ref;
}

/**
 * Published has its own way around, not the egg's pages: back home, everyone's, and what the owner put online, in
 * the order they lie (Everyone is above Published). While a thing is open it rests mid-height beside it, as icons.
 */
function PublishedRail({ slim }: { slim: boolean }) {
  const place = usePublishing((s) => s.place);
  // Beside a thing that is open, and beside the world, the rail rests mid-height as icons.
  const visiting = usePublishing((s) => !!s.visit || s.place === "everyone");
  const row = (label: string, icon: string, current: boolean, act: () => void) => (
    <button type="button" className="rail-item" aria-current={current ? "page" : undefined} data-tip={slim ? label : undefined} onClick={act}><Icon name={icon} size={16} /><span>{label}</span></button>
  );
  const rail = useEnds();
  return (
    <nav ref={rail} className="rail egg-surface" aria-label="Published" data-slim={slim || undefined} data-centre={visiting || undefined} data-tip-side="right">
      {row("Home", "home", false, () => { leave(); turn(false); })}
      <div className="rail-group">
        {row("Everyone", "globe", place === "everyone", () => { leave(); goTo("everyone"); })}
        {row("Published", "upload", place === "mine", () => { leave(); goTo("mine"); })}
      </div>
    </nav>
  );
}

/** One pinned record: its title, under its collection's icon. It opens as its page, over wherever you are. Gone when the record is. */
function PinnedRecord({ id, slim, current, children }: { id: string; slim: boolean; current: boolean; children: ReactNode }) {
  const rt = useEgg();
  const record = rt.useRecord(id);
  const collection = record && rt.definition.collections[record.collection];
  if (!record || !collection) return null;
  const label = rt.labelOf(id);
  return (
    <div className="rail-row">
      <button type="button" className="rail-item" aria-current={current ? "true" : undefined} data-tip={slim ? label : undefined} onClick={() => go({ record: id, overlay: null, stage: "closed" })}>
        <Icon name={collection.icon ?? "file-text"} size={16} /><span>{label}</span>
      </button>
      {children}
    </div>
  );
}

const byOrder = (a: Page, b: Page) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0);

export function Rail({ slim }: { slim: boolean }) {
  const side = usePublishing((s) => s.side);
  return side ? <PublishedRail slim={slim} /> : <PagesRail slim={slim} />;
}

function PagesRail({ slim }: { slim: boolean }) {
  const definition = useStore((s) => s.definition);
  const nav = useStore((s) => s.nav);
  const pins = useStore((s) => s.pins);
  const growth = useStore((s) => s.growth);
  const grown = growth.egg ? "egg" : "h_first";
  const fresh = Object.values(growth).some((g) => g.fresh);
  const pages = Object.values(definition.pages).filter((p) => p.kind !== "record").sort(byOrder);
  const canvas = nav.stage === "open";
  const here = nav.room || canvas ? null : nav.page;
  const atHome = !canvas && (nav.room || !nav.page || !definition.pages[nav.page]);
  const open = (id: string) => go({ room: false, page: id, record: null, stage: "closed", overlay: null });
  // Each page opened is counted, so a hatchling can see which ones the owner comes back to.
  useEffect(() => { if (here) void post("/api/use", { key: `page:${here}` }).catch(() => undefined); }, [here]);
  useEffect(() => { if (nav.record) void post("/api/use", { key: `page:${nav.record}` }).catch(() => undefined); }, [nav.record]);
  // In a rail longer than the window, the page you are on is brought clear of the faded ends.
  const rail = useEnds();
  useEffect(() => {
    const el = rail.current;
    const at = el?.querySelector('[aria-current="page"]');
    if (!el || !at) return;
    const box = el.getBoundingClientRect();
    const it = at.getBoundingClientRect();
    if (it.top < box.top + 40) el.scrollTop -= box.top + 40 - it.top;
    else if (it.bottom > box.bottom - 40) el.scrollTop += it.bottom - box.bottom + 40;
  }, [here, atHome, nav.overlay, slim]);

  const item = (p: Page, label = p.title) => {
    const mine = pins.some((x) => x.page === p.id && x.by === "user");
    return (
      <div className="rail-row" key={p.id}>
        <button type="button" className="rail-item" aria-current={here === p.id ? "page" : undefined} data-rail-page={p.id} data-tip={slim ? label : undefined} onClick={() => open(p.id)}>
          <Icon name={lookOf(definition, p).icon} size={16} /><span>{label}</span>
        </button>
        <button type="button" className="rail-pin" aria-label={mine ? "Unpin" : "Pin"} aria-pressed={mine} onClick={() => setPin(p.id, !mine)}><Icon name="pin" size={14} filled={mine} /></button>
      </div>
    );
  };
  const unpin = (pin: Pin) => {
    const theirs = pin.by !== "user";
    return <button type="button" className="rail-pin" data-by={theirs ? "hatchling" : "user"} aria-label="Unpin" data-tip={theirs ? pin.why ?? definition.hatchlings[pin.by]?.name ?? undefined : undefined} onClick={() => setPin(pin.page, false)}><Icon name={theirs ? "sparkles" : "pin"} size={14} filled /></button>;
  };

  return (
    <nav ref={rail} className="rail egg-surface" aria-label="Pages" data-slim={slim || undefined} data-tip-side="right">
      <button type="button" className="rail-item" aria-current={atHome ? "page" : undefined} data-tip={slim ? "Home" : undefined} onClick={() => go({ room: true, record: null, stage: "closed", overlay: null })}><Icon name="home" size={16} /><span>Home</span></button>
      <button type="button" className="rail-item" aria-current={nav.overlay === "growth" ? "page" : undefined} data-tip={slim ? "Growth" : undefined} onClick={() => go({ overlay: "growth", subject: grown })}><StageGlyph stage={growth[grown]?.stage ?? "egg"} size={16} dot={fresh} /><span>Growth</span></button>
      {pins.length > 0 && (
        <div className="rail-pins">
          {pins.map((pin) => {
            const p = definition.pages[pin.page];
            if (!p) return <PinnedRecord key={pin.page} id={pin.page} slim={slim} current={nav.record === pin.page}>{unpin(pin)}</PinnedRecord>;
            if (p.kind === "record") return null;
            // A pinned overview keeps its module in the label, including in the icon-only tooltip.
            const label = (p.kind === "home" ? `${definition.egg.modules.find((m) => m.id === pageModule(definition, p))?.name ?? "Module"} overview` : undefined) ?? p.title;
            return (
              <div className="rail-row" key={p.id}>
                <button type="button" className="rail-item" aria-current={here === p.id ? "true" : undefined} data-tip={slim ? label : undefined} onClick={() => open(p.id)}>
                  <Icon name={lookOf(definition, p).icon} size={16} /><span>{label}</span>
                </button>
                {unpin(pin)}
              </div>
            );
          })}
        </div>
      )}
      {pages.filter((p) => !pageModule(definition, p)).map((p) => item(p))}
      {definition.egg.modules.map((m) => {
        const first = moduleHome(definition, m.id);
        const mine = pages.filter((p) => pageModule(definition, p) === m.id && p.id !== first?.id);
        if (!first) return null;
        return (
          <div className="rail-group" key={m.id}>
            <button type="button" className="rail-name" onClick={() => open(first.id)}>{m.name}</button>
            {item(first, first.kind === "home" ? `${m.name} overview` : first.title)}
            {mine.map((p) => item(p))}
          </div>
        );
      })}
    </nav>
  );
}
