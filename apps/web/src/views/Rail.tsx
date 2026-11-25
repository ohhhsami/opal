// The way around, beside the page: home first, then what is pinned, then each module with its pages. Home is the
// room. A module opens on its overview. Hatchlings are not here: they are switched from the blob by the line you
// talk into. Any page can be pinned to the top, by the owner or, for a few, by a hatchling.
import { Icon } from "@egg/blocks";
import { moduleHome, type Page, pageModule, type Pin } from "@egg/schema";
import { useEffect } from "react";
import { post } from "../api.ts";
import { go, setState, toast, useStore } from "../state.ts";

const byOrder = (a: Page, b: Page) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0);

export function Rail({ slim }: { slim: boolean }) {
  const definition = useStore((s) => s.definition);
  const nav = useStore((s) => s.nav);
  const pins = useStore((s) => s.pins);
  const pages = Object.values(definition.pages).filter((p) => p.kind !== "record").sort(byOrder);
  const canvas = nav.stage === "open";
  const here = nav.room || canvas ? null : nav.page;
  const atHome = !canvas && (nav.room || !nav.page || !definition.pages[nav.page]);
  const open = (id: string) => go({ room: false, page: id, record: null, stage: "closed", overlay: null });
  // Each page opened is counted, so a hatchling can see which ones the owner comes back to.
  useEffect(() => { if (here) void post("/api/use", { key: `page:${here}` }).catch(() => undefined); }, [here]);
  const setPin = (id: string, on: boolean) => void post<{ pins: Pin[] }>("/api/pins", { page: id, on }).then((r) => setState({ pins: r.pins })).catch((e: Error) => toast(e.message));

  const item = (p: Page, label = p.title) => {
    const mine = pins.some((x) => x.page === p.id && x.by === "user");
    return (
      <div className="rail-row" key={p.id}>
        <button type="button" className="rail-item" aria-current={here === p.id ? "page" : undefined} data-rail-page={p.id} data-tip={slim ? label : undefined} onClick={() => open(p.id)}>
          <Icon name={p.icon ?? "file-text"} size={16} /><span>{label}</span>
        </button>
        <button type="button" className="rail-pin" aria-label={mine ? "Unpin" : "Pin"} aria-pressed={mine} onClick={() => setPin(p.id, !mine)}><Icon name="pin" size={14} filled={mine} /></button>
      </div>
    );
  };
  // A pinned overview goes by its module's name: "Overview" alone would not say whose.
  const pinned = pins.flatMap((pin) => {
    const p = definition.pages[pin.page];
    if (!p || p.kind === "record") return [];
    const module = p.kind === "home" ? definition.egg.modules.find((m) => m.id === pageModule(definition, p)) : undefined;
    return [{ pin, p, label: module?.name ?? p.title }];
  });

  return (
    <nav className="rail egg-surface" aria-label="Pages" data-slim={slim || undefined} data-tip-side="right">
      <button type="button" className="rail-item" aria-current={atHome ? "page" : undefined} data-tip={slim ? "Home" : undefined} onClick={() => go({ room: true, record: null, stage: "closed", overlay: null })}><Icon name="home" size={16} /><span>Home</span></button>
      {pinned.length > 0 && (
        <div className="rail-pins">
          {pinned.map(({ pin, p, label }) => {
            const theirs = pin.by !== "user";
            return (
              <div className="rail-row" key={p.id}>
                <button type="button" className="rail-item" aria-current={here === p.id ? "true" : undefined} data-tip={slim ? label : undefined} onClick={() => open(p.id)}>
                  <Icon name={p.icon ?? "file-text"} size={16} /><span>{label}</span>
                </button>
                <button type="button" className="rail-pin" data-by={theirs ? "hatchling" : "user"} aria-label="Unpin" data-tip={theirs ? pin.why ?? definition.hatchlings[pin.by]?.name ?? undefined : undefined} onClick={() => setPin(p.id, false)}><Icon name={theirs ? "sparkles" : "pin"} size={14} filled /></button>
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
            {item(first, first.kind === "home" ? "Overview" : first.title)}
            {mine.map((p) => item(p))}
          </div>
        );
      })}
    </nav>
  );
}
