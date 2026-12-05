// Growth. Two separate things, kept apart on purpose: where the subject stands, which the review works out from
// evidence, and ideas for what to do next. An idea is not a step to a stage: doing one changes the evidence, and the
// next review decides the stage again. A hatchling's growth is a tab of its own window (Hatchling.tsx); a module's
// opens from the marker by its title.
import { Icon, StageGlyph, useEgg } from "@egg/blocks";
import { DIMENSIONS, type GrowthPath, nextStage, PART_NAMES, STAGE_NAMES, STAGES } from "@egg/schema";
import { useEffect } from "react";
import { post } from "../api.ts";
import { talkTo, toast } from "../state.ts";
import { GrowthExplanation } from "./GrowthExplanation.tsx";
import { Sheet } from "./overlays.tsx";

const NEEDS: Record<string, string> = { "user-input": "Your input", "new-hatchling": "A helper", cloud: "Cloud", "new-block": "A new block" };
const STATUS: Record<string, string> = { approved: "Building", built: "Built", declined: "Declined" };
const review = () => void post("/api/growth/review").catch((e: Error) => toast(e.message));

function Idea({ subject, name, path, hatchling }: { subject: string; name: string; path: GrowthPath; hatchling: boolean }) {
  const self = path.by === "self" && hatchling;
  const act = (action: string) => void post(`/api/growth/${subject}/${action}`, { path: path.id }).catch((e: Error) => toast(e.message));
  return (
    <div className="idea" data-status={path.status}>
      <div className="idea-main">
        <span className="idea-title">{path.title}</span>
        <span className="egg-ink-2 idea-why">{path.issue ?? path.why}</span>
        <details className="idea-details">
          <summary>How this helps</summary>
          <GrowthExplanation path={path} helper={hatchling} owner={self ? name : "Opal"} />
        </details>
        {path.needs.length > 0 && (
          <span className="idea-meta egg-ink-3">
            {path.needs.map((n) => <span key={n}>{NEEDS[n]}</span>)}
          </span>
        )}
      </div>
      {path.status === "suggested" ? (
        <span className="idea-actions">
          <button type="button" className="egg-icon-button" aria-label="Talk about this" onClick={() => (hatchling ? talkTo(subject, `About "${path.title}": `) : talkTo("h_first", `About "${path.title}" in ${name}: `))}><Icon name="message-circle" size={15} /></button>
          <button type="button" className="egg-button" onClick={() => act("decline")}>Not this</button>
          <button type="button" className="egg-button" data-tone="accent" onClick={() => act("grow")}><Icon name={self ? "play" : "sprout"} size={14} />{self ? "Do it" : "Build"}</button>
        </span>
      ) : <span className="idea-status" data-status={path.status}>{self && path.status !== "declined" ? (path.status === "approved" ? "Working" : "Done") : STATUS[path.status]}</span>}
    </div>
  );
}

/** Where a subject stands, what the next stage takes, and what it could do next. */
export function GrowthBody({ subject, name }: { subject: string; name: string }) {
  const rt = useEgg();
  const g = rt.growth[subject];
  const hatchling = !!rt.definition.hatchlings[subject];
  useEffect(() => {
    if (g?.fresh) void post(`/api/growth/${subject}/seen`).catch((e: Error) => toast(e.message));
  }, [subject, g?.fresh]);
  if (!g) return <div className="growth-none"><button type="button" className="egg-button" onClick={review}><Icon name="refresh-cw" size={14} />Review</button></div>;
  const parts = PART_NAMES[hatchling ? "hatchling" : "module"];
  const reached = STAGES.indexOf(g.stage);
  const next = nextStage(g.scores, g.stage !== "egg");
  const mean = DIMENSIONS.reduce((s, d) => s + g.scores[d], 0) / DIMENSIONS.length;
  const bars = [{ part: "overall" as const, v: mean }, ...DIMENSIONS.map((d) => ({ part: d, v: g.scores[d] }))];
  const gap = (part: string) => next?.gaps.find((x) => x.part === part);
  const open = g.paths.filter((p) => p.status === "suggested" || p.status === "approved");
  const closed = g.paths.filter((p) => p.status === "built" || p.status === "declined");
  return (
    <>
      <section className="growth-part">
        <div className="growth-label"><span>Now</span><span className="egg-ink-3">Reviewed {new Date(g.reviewedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}<button type="button" className="egg-icon-button" aria-label="Review again" onClick={review}><Icon name="refresh-cw" size={13} /></button></span></div>
        <div className="growth-path">
          {STAGES.map((s, i) => <div key={s} className="growth-stop" data-reached={i <= reached || undefined} data-here={i === reached || undefined}><StageGlyph stage={s} size={i === reached ? 26 : 18} /><span>{STAGE_NAMES[s]}</span></div>)}
        </div>
      </section>
      {g.paths.length > 0 && (
        <section className="growth-part">
          <div className="growth-label"><span>{next ? `To grow to ${STAGE_NAMES[next.stage]}` : "Ideas"}</span></div>
          <div className="ideas">
            {open.map((p) => <Idea key={p.id} subject={subject} name={name} path={p} hatchling={hatchling} />)}
            {closed.map((p) => <Idea key={p.id} subject={subject} name={name} path={p} hatchling={hatchling} />)}
          </div>
        </section>
      )}
      <section className="growth-part">
        <div className="growth-label"><span>{next ? `What ${STAGE_NAMES[next.stage]} takes` : g.stage === "egg" ? "Not built yet" : "Fully grown"}</span>{next && next.gaps.length > 0 && <span className="egg-ink-3"><i className="growth-key" />Level needed</span>}</div>
        <div className="growth-scores">
          {bars.map(({ part, v }) => {
            const need = gap(part);
            return (
              <div key={part} className="growth-score" data-short={need ? true : undefined} data-overall={part === "overall" || undefined}>
                <span className="growth-bar"><span style={{ height: `${Math.round(v * 100)}%` }} />{need && <i style={{ bottom: `${Math.round(need.want * 100)}%` }} />}</span>
                <span>{parts[part]}</span>
              </div>
            );
          })}
        </div>
        {g.missing.length > 0 && <div className="growth-missing">{g.missing.slice(0, 4).map((m, i) => <span key={i} className="egg-ink-2">{m.evidence}</span>)}</div>}
      </section>
    </>
  );
}

/** A module's growth, opened from the marker by its title. */
export function Growth({ subject }: { subject: string }) {
  const rt = useEgg();
  const name = rt.definition.egg.modules.find((m) => m.id === subject)?.name ?? rt.definition.egg.name;
  return (
    <Sheet wide>
      <div className="growth">
        <header className="growth-head">
          <div className="growth-name">{name}</div>
          <button type="button" className="egg-button" onClick={() => talkTo("h_first", `About ${name}: `)}><Icon name="message-circle" size={14} />Talk</button>
        </header>
        <GrowthBody subject={subject} name={name} />
      </div>
    </Sheet>
  );
}
