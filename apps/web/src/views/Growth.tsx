// The growth view. Two separate things, kept apart on purpose: where the subject stands, which the review works
// out from evidence, and ideas for what to build next. An idea is not a step to a stage: building one changes the
// evidence, and the next review decides the stage again. Changing direction is a conversation with the hatchling.
import { Icon, StageGlyph, useEgg } from "@egg/blocks";
import { type Dimension, DIMENSIONS, type GrowthPath, nextStage, STAGE_NAMES, STAGES } from "@egg/schema";
import { useEffect } from "react";
import { post } from "../api.ts";
import { go, talkTo, toast } from "../state.ts";
import { Sheet } from "./overlays.tsx";

const PART: Record<Dimension | "overall", string> = { overall: "Overall", purposeFit: "Fit", dataCompleteness: "Data", views: "Views", inputEase: "Input", automation: "Automation", freshness: "Fresh", reliability: "Reliable" };
const NEEDS: Record<string, string> = { "user-input": "Your input", "new-hatchling": "A hatchling", cloud: "Cloud", "new-block": "A new block" };
const STATUS: Record<string, string> = { approved: "Building", built: "Built", declined: "Declined" };
const cost = (tokens: number) => (tokens ? `${Math.round(tokens / 1000)}k tokens` : "Free");

function Idea({ subject, name, path }: { subject: string; name: string; path: GrowthPath }) {
  const act = (action: string) => void post(`/api/growth/${subject}/${action}`, { path: path.id }).catch((e: Error) => toast(e.message));
  return (
    <div className="idea" data-status={path.status}>
      <div className="idea-main">
        <span className="idea-title">{path.title}</span>
        <span className="egg-ink-2 idea-why">{path.why}</span>
        <span className="idea-meta egg-ink-3"><span>{cost(path.estTokens)}</span>{path.needs.map((n) => <span key={n}>{NEEDS[n]}</span>)}</span>
      </div>
      {path.status === "suggested" ? (
        <span className="idea-actions">
          <button type="button" className="egg-icon-button" aria-label="Talk about this" onClick={() => talkTo("h_first", `About "${path.title}" in ${name}: `)}><Icon name="message-circle" size={15} /></button>
          <button type="button" className="egg-button" onClick={() => act("decline")}>Not this</button>
          <button type="button" className="egg-button" data-tone="accent" onClick={() => act("grow")}><Icon name="sprout" size={14} />Build</button>
        </span>
      ) : <span className="idea-status" data-status={path.status}>{STATUS[path.status]}</span>}
    </div>
  );
}

/** Every subject that has been reviewed, the egg and its modules first, then the hatchlings: one row to move between them. */
function Subjects({ subject }: { subject: string }) {
  const rt = useEgg();
  const d = rt.definition;
  const name = (id: string) => (d.hatchlings[id] ? d.hatchlings[id].name ?? (d.hatchlings[id].kind === "first" ? "Chief" : "Hatchling") : id === "egg" ? d.egg.name : d.egg.modules.find((m) => m.id === id)?.name ?? id);
  const order = ["egg", ...d.egg.modules.map((m) => m.id), ...Object.keys(d.hatchlings).sort((a) => (a === "h_first" ? -1 : 0))];
  const all = order.filter((id) => rt.growth[id]);
  if (all.length < 2) return null;
  return (
    <div className="growth-subjects" role="tablist">
      {all.map((id) => {
        const g = rt.growth[id]!;
        return <button key={id} type="button" role="tab" className="growth-subject" aria-selected={id === subject} onClick={() => go({ overlay: "growth", subject: id })}><StageGlyph stage={g.stage} size={15} dot={g.fresh || g.paths.some((p) => p.status === "suggested")} /><span>{name(id)}</span></button>;
      })}
    </div>
  );
}

export function Growth({ subject }: { subject: string }) {
  const rt = useEgg();
  const g = rt.growth[subject];
  useEffect(() => { void post(`/api/growth/${subject}/seen`).catch(() => undefined); }, [subject]);
  const h = rt.definition.hatchlings[subject];
  const name = h ? h.name ?? (h.kind === "first" ? "Chief" : "Hatchling") : rt.definition.egg.modules.find((m) => m.id === subject)?.name ?? rt.definition.egg.name;
  const head = (
    <>
    <Subjects subject={subject} />
    <header className="growth-head">
      <div><div className="growth-name">{name}</div>{h && <div className="egg-ink-2">{h.job}</div>}</div>
      <span className="growth-head-end">
        {/* Any hatchling, the first too, can be opened from the day it is made, before its growth has ever been reviewed. */}
        {h && <button type="button" className="egg-button" onClick={() => go({ overlay: "hatchling", subject })}>Details</button>}
        <button type="button" className="egg-button" onClick={() => (h ? talkTo(h.id) : talkTo("h_first", `About ${name}: `))}><Icon name="message-circle" size={14} />Talk</button>
        <button type="button" className="egg-icon-button" aria-label="Review again" onClick={() => void post("/api/growth/review").catch((e: Error) => toast(e.message))}><Icon name="refresh-cw" size={14} /></button>
      </span>
    </header>
    </>
  );
  if (!g) return <Sheet><div className="growth">{head}</div></Sheet>;
  const reached = STAGES.indexOf(g.stage);
  const next = nextStage(g.scores, g.stage !== "egg");
  const mean = DIMENSIONS.reduce((s, d) => s + g.scores[d], 0) / DIMENSIONS.length;
  const bars = [{ part: "overall" as const, v: mean }, ...DIMENSIONS.map((d) => ({ part: d, v: g.scores[d] }))];
  const gap = (part: string) => next?.gaps.find((x) => x.part === part);
  const open = g.paths.filter((p) => p.status === "suggested" || p.status === "approved");
  const closed = g.paths.filter((p) => p.status === "built" || p.status === "declined");
  return (
    <Sheet wide>
      <div className="growth">
        {head}
        <section className="growth-part">
          <div className="growth-label"><span>Now</span><span className="egg-ink-3">Reviewed {new Date(g.reviewedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span></div>
          <div className="growth-path">
            {STAGES.map((s, i) => <div key={s} className="growth-stop" data-reached={i <= reached || undefined} data-here={i === reached || undefined}><StageGlyph stage={s} size={i === reached ? 26 : 18} /><span>{STAGE_NAMES[s]}</span></div>)}
          </div>
        </section>
        <section className="growth-part">
          <div className="growth-label"><span>{next ? `What ${STAGE_NAMES[next.stage]} takes` : "Fully grown"}</span>{next && <span className="egg-ink-3"><i className="growth-key" />Level needed</span>}</div>
          <div className="growth-scores">
            {bars.map(({ part, v }) => {
              const need = gap(part);
              return (
                <div key={part} className="growth-score" data-short={need ? true : undefined} data-overall={part === "overall" || undefined}>
                  <span className="growth-bar"><span style={{ height: `${Math.round(v * 100)}%` }} />{need && <i style={{ bottom: `${Math.round(need.want * 100)}%` }} />}</span>
                  <span>{PART[part]}</span>
                </div>
              );
            })}
          </div>
          {g.missing.length > 0 && <div className="growth-missing">{g.missing.slice(0, 4).map((m, i) => <span key={i} className="egg-ink-2">{m.evidence}</span>)}</div>}
        </section>
        {g.paths.length > 0 && (
          <section className="growth-part">
            <div className="growth-label"><span>Ideas</span><span className="egg-ink-3">Reviewed again after each build</span></div>
            <div className="ideas">
              {open.map((p) => <Idea key={p.id} subject={subject} name={name} path={p} />)}
              {closed.map((p) => <Idea key={p.id} subject={subject} name={name} path={p} />)}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
