// Navigation, hatchling and feedback blocks.
import { breadcrumbs, pageTree, type Proposal, STAGE_NAMES, type TreeNode } from "@egg/schema";
import { useRef, useState } from "react";
import { runAction } from "../core/actions.ts";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import { Popover } from "../core/popover.tsx";
import { PressNote, usePressing } from "../core/pressing.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { type SearchHit, useEgg, useSurface } from "../core/runtime.ts";
import { StageGlyph } from "../core/stage-glyph.tsx";

function Tree({ nodes, depth = 0 }: { nodes: TreeNode[]; depth?: number }) {
  const rt = useEgg();
  return <>{nodes.map((n) => (
    <div key={n.page.id}>
      <button type="button" className="egg-menu-item egg-tree-item" style={{ paddingLeft: 8 + depth * 14 }} onClick={() => rt.open({ page: n.page.id })}><Icon name={n.page.icon ?? "file-text"} size={14} /><span>{n.page.title}</span></button>
      <Tree nodes={n.children} depth={depth + 1} />
    </div>
  ))}</>;
}

function SidebarTree({ c }: BlockProps<{ root?: string }>) {
  const rt = useEgg();
  const all = pageTree(rt.definition);
  const find = (nodes: TreeNode[]): TreeNode | undefined => { for (const n of nodes) { if (n.page.id === c.root) return n; const hit = find(n.children); if (hit) return hit; } return undefined; };
  return <nav className="egg-tree"><Tree nodes={c.root ? find(all)?.children ?? [] : all} /></nav>;
}

export function Crumbs({ pageId }: { pageId: string }) {
  const rt = useEgg();
  const path = breadcrumbs(rt.definition, pageId);
  return <nav className="egg-crumbs">{path.map((p, i) => <span key={p.id}>{i > 0 && <Icon name="chevron-right" size={12} />}<button type="button" className="egg-bare" aria-current={i === path.length - 1 ? "page" : undefined} onClick={() => rt.open({ page: p.id })}>{p.title}</button></span>)}</nav>;
}

export function openHit(rt: ReturnType<typeof useEgg>, hit: SearchHit): void {
  if (hit.kind === "page") rt.open({ page: hit.ref });
  else if (hit.kind === "record") rt.open({ record: hit.ref });
  else if (hit.kind === "hatchling") rt.open({ talk: hit.ref });
  else if (hit.kind === "collection") { const page = Object.values(rt.definition.pages).find((p) => p.components.some((c) => c.collection === hit.ref || rt.definition.views[String(c.view)]?.collection === hit.ref)); if (page) rt.open({ page: page.id }); }
  else if (hit.ref === "action:stage") rt.open({ talk: "h_first" });
  else window.dispatchEvent(new CustomEvent("egg:action", { detail: hit.ref }));
}

const HIT_ICON: Record<string, string> = { page: "file-text", record: "circle-dot", hatchling: "bird", action: "corner-down-left", collection: "database" };

export function SearchBox({ placeholder, autoFocus, onDone }: { placeholder?: string; autoFocus?: boolean; onDone?: () => void }) {
  const rt = useEgg();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [at, setAt] = useState(0);
  // Answers can come back out of order while typing: only the answer to the latest text is shown.
  const asked = useRef(0);
  const run = (text: string) => { setQ(text); setAt(0); const n = ++asked.current; void rt.search(text).then((h) => { if (n === asked.current) setHits(h); }).catch(() => { if (n === asked.current) setHits([]); }); };
  // The box closes first, then the hit opens: a hit that opens a sheet of its own must not be closed with the box.
  const go = (hit: SearchHit | undefined) => { if (!hit) return; setQ(""); setHits([]); onDone?.(); openHit(rt, hit); };
  return (
    <div className="egg-search">
      <div className="egg-search-line"><Icon name="search" size={15} /><input className="egg-input" autoFocus={autoFocus} value={q} placeholder={placeholder} onChange={(e) => run(e.target.value)} onFocus={() => { if (!q) run(""); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(at + 1, hits.length - 1)); } if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(at - 1, 0)); } if (e.key === "Enter") go(hits[at]); if (e.key === "Escape") onDone?.(); }} /></div>
      {hits.length > 0 && <div className="egg-search-hits">{hits.slice(0, 9).map((h, i) => <button type="button" key={h.ref} className="egg-menu-item" aria-pressed={i === at} onMouseEnter={() => setAt(i)} onClick={() => go(h)}><Icon name={HIT_ICON[h.kind]} size={14} /><span>{h.title}</span>{h.snippet && <span className="egg-ink-3 egg-search-snippet">{h.snippet}</span>}</button>)}</div>}
    </div>
  );
}

function LinkCard({ c }: BlockProps<{ page: string; label?: string; icon?: string }>) {
  const rt = useEgg();
  const page = rt.definition.pages[c.page];
  if (!page) return null;
  return <button type="button" className="egg-linkcard" onClick={() => rt.open({ page: page.id })}><Icon name={c.icon ?? page.icon ?? "file-text"} size={18} /><span>{c.label ?? page.title}</span></button>;
}

export function Marker({ subject, size }: { subject: string; size?: number }) {
  const rt = useEgg();
  const g = rt.growth[subject];
  if (!g) return null;
  return <button type="button" className="egg-bare egg-marker" aria-label={STAGE_NAMES[g.stage]} onClick={(e) => { e.stopPropagation(); rt.open({ growth: subject }); }}><StageGlyph stage={g.stage} dot={g.fresh || g.paths.some((p) => p.status === "suggested")} size={size} /></button>;
}

function HatchlingChip({ c }: BlockProps<{ hatchling: string }>) {
  const rt = useEgg();
  const h = rt.definition.hatchlings[c.hatchling];
  if (!h) return null;
  const line = rt.activity[h.id];
  return <span className="egg-hatchling-chip"><Icon name="bird" size={15} /><button type="button" className="egg-bare" onClick={() => rt.open({ talk: h.id })}>{h.name ?? (h.kind === "first" ? "Chief" : "Hatchling")}</button>{line && <span className="egg-ink-3 egg-activity">{line}</span>}<Marker subject={h.id} /></span>;
}

/** One quiet line that updates in place, not a stream of bubbles. */
function ActivityLine({ c }: BlockProps<{ hatchling?: string }>) {
  const rt = useEgg();
  const [id, line] = c.hatchling ? [c.hatchling, rt.activity[c.hatchling]] : Object.entries(rt.activity).find(([, l]) => l) ?? [null, null];
  if (!line || !id) return <div className="egg-activity-line" />;
  return <div className="egg-activity-line"><span className="egg-pulse" /><span className="egg-ink-2">{rt.definition.hatchlings[id]?.name ?? (id === "h_first" ? "Chief" : "Hatchling")}</span><span className="egg-ink-3">{line}</span></div>;
}

type Arrival = { name: string; job: string; reads: string[]; changes: string[]; dataLeaves: string[] | null; tokensPerDay?: number; routines?: string[] };

/** What a waiting change says: its title, then an arrival's facts, the reasons it was held, or why it was made. */
export function ProposalMain({ p }: { p: Proposal }) {
  const rt = useEgg();
  // An arrival, a hatchling growing, or two becoming one: what it does, the reach it gains, the cost.
  const a = p.kind === "bus" || p.kind === "grow" || p.kind === "merge" ? (p.preview as Arrival) : null;
  const names = (refs: string[]) => refs.map((r) => (r === "*" ? "Everything" : rt.definition.collections[r.split(".")[0]!]?.name ?? r)).filter((v, i, l) => l.indexOf(v) === i).join(", ") || "–";
  const reasons = (p.payload as { reasons?: string[] } | undefined)?.reasons;
  return (
    <div className="egg-proposal-main">
      <span className="egg-proposal-title">{p.title}</span>
      {a ? <div className="egg-proposal-facts"><span><span className="egg-ink-3">Does</span>{a.job}</span><span><span className="egg-ink-3">Reads</span>{names(a.reads)}</span><span><span className="egg-ink-3">Changes</span>{names(a.changes)}</span><span><span className="egg-ink-3">Leaves this Mac</span>{a.dataLeaves ? names(a.dataLeaves) || "Yes" : "Nothing"}</span>{p.kind === "merge" && a.routines?.length ? <span><span className="egg-ink-3">Routines</span>{a.routines.join(", ")}</span> : null}{a.tokensPerDay ? <span><span className="egg-ink-3">Up to</span>{Math.round(a.tokensPerDay / 1000)}k tokens a day</span> : null}</div>
        : reasons?.length ? <span className="egg-ink-2">{reasons.slice(0, 2).join(" · ")}</span> : p.why !== p.title ? <span className="egg-ink-2">{p.why}</span> : null}
      {p.sources?.length ? <span className="egg-ink-3">{p.sources.map((u) => { try { return new URL(u).hostname; } catch { return u; } }).join(" · ")}</span> : null}
    </div>
  );
}

/** A card the owner can answer with "Always": a held removal, money change or structure change. */
export const canAlways = (p: Proposal): boolean => (p.kind === "data-ops" || p.kind === "definition") && !!(p.payload as { asks?: string[] } | null)?.asks?.length;

/** A change waiting for the user. An arrival card says who is coming, what it may read and change, and the cost. */
export function ProposalRow({ p }: { p: Proposal }) {
  const rt = useEgg();
  const k = usePressing();
  return (
    <div className="egg-proposal">
      <ProposalMain p={p} />
      <button type="button" className="egg-icon-button" aria-label="Decline" {...k.button("no")} onClick={() => k.press("no", () => rt.decide(p.id, false))}><Icon name="x" size={15} /></button>
      {canAlways(p) && <button type="button" className="egg-button" {...k.button("always")} onClick={() => k.press("always", () => rt.decide(p.id, true, undefined, true))}>Always</button>}
      <button type="button" className="egg-icon-button egg-accept" aria-label="Accept" {...k.button("yes")} onClick={() => k.press("yes", () => rt.decide(p.id, true))}><Icon name="check" size={15} /></button>
      <PressNote p={k} />
    </div>
  );
}

function ProposalCard({ c }: BlockProps<{ limit?: number }>) {
  const rt = useEgg();
  const waiting = rt.proposals.filter((p) => p.status === "waiting").slice(0, c.limit ?? 2);
  return <div className="egg-proposals">{waiting.map((p) => <ProposalRow key={p.id} p={p} />)}</div>;
}

function Ask({ c }: BlockProps<{ placeholder?: string }>) {
  const rt = useEgg();
  const [text, setText] = useState("");
  return <div className="egg-quickadd"><Icon name="sparkles" size={15} /><input className="egg-input" value={text} placeholder={c.placeholder ?? "Ask"} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { rt.ask(text.trim()); setText(""); } }} /></div>;
}

function EmptyState({ c }: BlockProps<{ text: string; label?: string; action?: never }>) {
  const rt = useEgg();
  const s = useSurface();
  return <div className="egg-empty"><EditText className="egg-ink-2" value={c.text} onCommit={(text) => s.patch(c.id, { text }, "Edit")} disabled={!s.editable} />{c.label && c.action && <button type="button" className="egg-button" onClick={() => runAction(c.action, rt, s)}>{c.label}</button>}</div>;
}

function Confirm({ c }: BlockProps<{ text: string; label: string; action: never }>) {
  const rt = useEgg();
  const s = useSurface();
  return <div className="egg-confirm"><span>{c.text}</span><button type="button" className="egg-button" data-tone="accent" onClick={() => runAction(c.action, rt, s)}>{c.label}</button></div>;
}

registerBlock("SidebarTree", SidebarTree);
registerBlock("Breadcrumbs", () => { const s = useSurface(); return s.page ? <Crumbs pageId={s.page.id} /> : null; });
registerBlock("SearchPalette", ({ c }: BlockProps<{ placeholder?: string }>) => <SearchBox placeholder={c.placeholder} />);
registerBlock("LinkCard", LinkCard);
registerBlock("HatchlingChip", HatchlingChip);
registerBlock("ActivityLine", ActivityLine);
registerBlock("ProposalCard", ProposalCard);
registerBlock("GrowthMarker", ({ c }: BlockProps<{ subject: string }>) => <Marker subject={c.subject} />);
registerBlock("Ask", Ask);
registerBlock("EmptyState", EmptyState);
registerBlock("Toast", () => null);
registerBlock("Confirm", Confirm);
