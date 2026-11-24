// The growth view: the one deliberately playful place in the app. A path map of the stages reached and the
// branches ahead. Each branch is a card with three actions: grow this, not this, comment.
import { Icon, StageGlyph, useEgg } from "@egg/blocks";
import { type Dimension, type GrowthPath, STAGE_NAMES, STAGES } from "@egg/schema";
import { useEffect, useState } from "react";
import { post } from "../api.ts";
import { go, toast } from "../state.ts";
import { Sheet } from "./overlays.tsx";

const DIMENSION: Record<Dimension, string> = { purposeFit: "Fit", dataCompleteness: "Data", views: "Views", inputEase: "Input", automation: "Automation", freshness: "Fresh", reliability: "Reliable" };
const NEEDS: Record<string, string> = { "user-input": "Your input", "new-hatchling": "A hatchling", cloud: "Cloud", "new-block": "A new block" };
const cost = (tokens: number) => (tokens ? `${Math.round(tokens / 1000)}k tokens` : "Free");

function Branch({ subject, path }: { subject: string; path: GrowthPath }) {
  const [commenting, setCommenting] = useState(false);
  const act = (action: string, text?: string) => void post(`/api/growth/${subject}/${action}`, { path: path.id, text }).catch((e: Error) => toast(e.message));
  return (
    <div className="branch" data-status={path.status}>
      <div className="branch-title">{path.title}</div>
      <div className="egg-ink-2 branch-why">{path.why}</div>
      <div className="branch-meta egg-ink-3"><span>{cost(path.estTokens)}</span>{path.needs.map((n) => <span key={n}>{NEEDS[n]}</span>)}{path.status !== "suggested" && <span className="branch-status">{path.status[0]!.toUpperCase() + path.status.slice(1)}</span>}</div>
      {path.status === "suggested" && (commenting ? (
        <input className="egg-input" autoFocus onKeyDown={(e) => { if (e.key === "Enter" && e.currentTarget.value.trim()) { act("comment", e.currentTarget.value.trim()); setCommenting(false); } if (e.key === "Escape") setCommenting(false); }} onBlur={() => setCommenting(false)} />
      ) : (
        <div className="branch-actions">
          <button type="button" className="egg-button" data-tone="accent" onClick={() => act("grow")}><Icon name="sprout" size={14} />Grow this</button>
          <button type="button" className="egg-button" onClick={() => act("decline")}>Not this</button>
          <button type="button" className="egg-icon-button" aria-label="Comment" onClick={() => setCommenting(true)}><Icon name="message-circle" size={15} /></button>
        </div>
      ))}
    </div>
  );
}

export function Growth({ subject }: { subject: string }) {
  const rt = useEgg();
  const g = rt.growth[subject];
  const [note, setNote] = useState("");
  useEffect(() => { void post(`/api/growth/${subject}/seen`).catch(() => undefined); }, [subject]);
  const h = rt.definition.hatchlings[subject];
  const name = h ? h.name ?? "Hatchling" : rt.definition.egg.modules.find((m) => m.id === subject)?.name ?? rt.definition.egg.name;
  // A hatchling can be opened from the day it is made, before its growth has ever been reviewed.
  const open = h && h.kind !== "first" && <button type="button" className="egg-button" onClick={() => go({ overlay: "hatchling", subject })}>Open</button>;
  if (!g) return <Sheet><div className="growth"><header className="growth-head"><div><div className="growth-name">{name}</div>{h && <div className="egg-ink-2">{h.job}</div>}</div><span className="growth-head-end">{open}<button type="button" className="egg-button" onClick={() => void post("/api/growth/review")}>Review</button></span></header></div></Sheet>;
  const reached = STAGES.indexOf(g.stage);
  const scores = (Object.keys(DIMENSION) as Dimension[]).map((d) => ({ d, v: g.scores[d] }));
  return (
    <Sheet wide>
      <div className="growth">
        <header className="growth-head">
          <div><div className="growth-name">{name}</div>{h && <div className="egg-ink-2">{h.job}</div>}</div>
          <span className="growth-head-end">
            {open}
            <button type="button" className="egg-icon-button" aria-label="Review" onClick={() => void post("/api/growth/review")}><Icon name="refresh-cw" size={14} /></button>
          </span>
        </header>
        <div className="growth-path">
          {STAGES.map((s, i) => <div key={s} className="growth-stop" data-reached={i <= reached || undefined} data-here={i === reached || undefined}><StageGlyph stage={s} size={i === reached ? 30 : 22} /><span>{STAGE_NAMES[s]}</span></div>)}
        </div>
        <div className="growth-scores">{scores.map(({ d, v }) => <div key={d} className="growth-score"><span className="growth-bar"><span style={{ height: `${Math.round(v * 100)}%` }} /></span><span className="egg-ink-3">{DIMENSION[d]}</span></div>)}</div>
        {g.missing.length > 0 && <div className="growth-missing">{g.missing.map((m, i) => <span key={i} className="egg-ink-2">{m.evidence}</span>)}</div>}
        <div className="growth-branches">{g.paths.map((p) => <Branch key={p.id} subject={subject} path={p} />)}</div>
        <div className="egg-quickadd"><Icon name="message-circle" size={15} /><input className="egg-input" value={note} placeholder="Comment" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && note.trim()) { void post(`/api/growth/${subject}/comment`, { text: note.trim() }); setNote(""); } }} /></div>
        {g.comments.length > 0 && <div className="growth-comments">{g.comments.slice(-4).map((c, i) => <span key={i} className="egg-ink-2">{c.text}</span>)}</div>}
      </div>
    </Sheet>
  );
}
