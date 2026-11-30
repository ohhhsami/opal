// A published thing, opened inside Egg: someone else's site used in place, or a shared board joined as the owner.
// The frame is the network's own page; the owner's visiting session rides in its address, after the #.
import { Icon } from "@egg/blocks";
import { useEffect } from "react";
import { leave, usePublishing } from "./store.ts";

export function Visit() {
  const visit = usePublishing((s) => s.visit);
  useEffect(() => {
    if (!visit) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); leave(); } };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [visit]);
  if (!visit) return null;
  const address = visit.url.split("#")[0]!;
  return (
    <div className="pub-visit egg-surface" role="dialog" aria-label={visit.title}>
      <header className="pub-visit-head">
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={leave}><Icon name="chevron-left" size={16} /></button>
        <span className="pub-visit-title">{visit.title}</span>
        <button type="button" className="egg-icon-button" aria-label="Copy the address" onClick={() => void navigator.clipboard.writeText(address)}><Icon name="copy" size={15} /></button>
        <button type="button" className="egg-icon-button" aria-label="Open in the browser" onClick={() => window.open(address, "_blank", "noopener")}><Icon name="external-link" size={15} /></button>
      </header>
      <iframe key={visit.url} src={visit.url} title={visit.title} allow="fullscreen; clipboard-write" referrerPolicy="no-referrer" />
    </div>
  );
}
