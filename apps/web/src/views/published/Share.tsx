// Publishing one thing: public or private, its address, who may edit when people are in it together.
// The same panel sits behind the share button on a site and behind a card in Published.
import { Icon } from "@egg/blocks";
import type { SiteEdit } from "@egg/schema";
import { useEffect, useState } from "react";
import { ApiError, del, post } from "../../api.ts";
import { toast } from "../../state.ts";
import { SignInInvite } from "./Account.tsx";
import { Qr } from "./Qr.tsx";
import { publishSite, refresh, share, usePublishing, type Published } from "./store.ts";

/** One choice out of a few. Its own copy: the one in Settings brings the whole settings sheet with it. */
export function Seg<T extends string>({ options, value, onPick, disabled }: { disabled?: boolean; options: readonly { id: T; label: string; icon?: string }[]; value: T; onPick: (v: T) => void }) {
  return <span className="seg" role="group">{options.map((o) => <button type="button" key={o.id} disabled={disabled} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>{o.icon && <Icon name={o.icon} size={15} filled={o.id === value} />}{o.label}</button>)}</span>;
}

const SEEN = [{ id: "private", label: "Private", icon: "lock" }, { id: "public", label: "Public", icon: "globe" }] as const;
const EDIT = [{ id: "owner", label: "Me" }, { id: "people", label: "People" }, { id: "signed-in", label: "Signed in" }, { id: "anyone", label: "Anyone" }] as const;

export function SharePanel({ source, title }: { source: string; title: string }) {
  const shelf = usePublishing((s) => s.shelf);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seen, setSeen] = useState<"private" | "public">("private");
  const [names, setNames] = useState<string | null>(null);
  const site = shelf?.mine.find((m) => m.source === source) ?? null;
  const run = async (work: Promise<unknown>) => {
    setBusy(true);
    setError("");
    try { await work; }
    catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete the request");
      if (e instanceof ApiError && e.status === 401) await refresh();
    } finally { setBusy(false); }
  };
  const change = (patch: Partial<Pick<Published, "visibility" | "edit" | "editors">>) => run(post(`/api/published/${site!.id}`, patch).then(refresh));
  const issue = error && <span className="share-note" role="alert">{error}</span>;

  if (!shelf?.network) return <div className="share"><span className="share-note">Cloud first</span></div>;
  if (!shelf.account) return <div className="share"><SignInInvite compact /></div>;
  if (!site) {
    return (
      <div className="share">
        <Seg disabled={busy} options={SEEN} value={seen} onPick={setSeen} />
        <button type="button" className="egg-button" data-tone="accent" disabled={busy} onClick={() => run(publishSite(source, seen, title))}>{busy ? "Publishing…" : "Publish"}</button>
        {issue}
      </div>
    );
  }
  const editors = names ?? site.editors.join(", ");
  return (
    <div className="share">
      <Seg disabled={busy} options={SEEN} value={site.visibility} onPick={(visibility) => change({ visibility })} />
      <div className="share-address">
        <span>{site.url.replace(/^https?:\/\//, "")}</span>
        <button type="button" className="egg-icon-button" aria-label="Copy the address" onClick={() => { void navigator.clipboard.writeText(site.url); toast("Copied"); }}><Icon name="copy" size={15} /></button>
      </div>
      <Qr text={site.url} />
      {site.together && (
        <div className="share-edit">
          <span className="share-label"><Icon name="pen" size={14} />Edits</span>
          <Seg disabled={busy} options={EDIT} value={site.edit} onPick={(edit: SiteEdit) => change({ edit })} />
          {site.edit === "people" && (
            <input disabled={busy} className="well" placeholder="Names" aria-label="Who may edit" value={editors} onChange={(e) => setNames(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              onBlur={() => { if (names !== null) { change({ editors: names.split(/[\s,]+/).map((n) => n.trim().toLowerCase()).filter(Boolean) }); setNames(null); } }} />
          )}
        </div>
      )}
      <div className="share-ends">
        {site.canRollBack && <button type="button" className="egg-button" disabled={busy} onClick={() => run(post(`/api/published/${site.id}/rollback`, { version: site.version }).then(refresh))}>Restore previous version</button>}
        <button type="button" className="egg-button" disabled={busy} onClick={() => run(publishSite(source, site.visibility, site.title))}><Icon name="refresh-cw" size={14} />{busy ? "Working" : "Update"}</button>
        <button type="button" className="egg-button" disabled={busy} onClick={() => run(del(`/api/published/${site.id}`).then(refresh))}><Icon name="trash-2" size={14} />Unpublish</button>
      </div>
      {issue}
    </div>
  );
}

/** Sharing one thing, opened from the top bar's More when the owner wants it. */
export function ShareSheet() {
  const sharing = usePublishing((s) => s.sharing);
  // Escape closes this sheet and nothing behind it.
  useEffect(() => {
    if (!sharing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); share(null); } };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [sharing]);
  if (!sharing) return null;
  return (
    <div className="sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget) share(null); }}>
      <div className="sheet egg-surface share-sheet" data-egg-panel role="dialog" aria-label="Share">
        <header className="sheet-head"><h2 className="sheet-title">{sharing.title}</h2><button type="button" className="egg-icon-button" aria-label="Close" onClick={() => share(null)}><Icon name="x" size={16} /></button></header>
        <div className="sheet-body"><SharePanel key={sharing.source} source={sharing.source} title={sharing.title} /></div>
      </div>
    </div>
  );
}
