// A card on the canvas. A card and a page are the same thing at different sizes: the same blocks render both,
// which is why a card can be promoted into the app.
import { EmbedFrame, FilePreview, GroupsChart, Icon, renderMermaid, useEgg, ViewBody } from "@egg/blocks";
import { chartCurrency, type Card, type CardItem } from "@egg/schema";
import { type CSSProperties, type SyntheticEvent, useEffect, useRef, useState } from "react";
import { del, post } from "../api.ts";
import { getState, type PendingCard, setState, toast } from "../state.ts";
import { Choices } from "./Choices.tsx";
import { nameOf } from "./floor.ts";
import { Editable, saveCard } from "./Editable.tsx";
import { answer } from "./answer.ts";

function Diagram({ source }: { source: string }) {
  const rt = useEgg();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) void renderMermaid(source, ref.current, rt.dark).catch(() => undefined); }, [source, rt.dark]);
  return <div className="card-diagram" ref={ref} />;
}

function Rows({ columns, rows }: { columns?: string[]; rows: (string | number | null)[][] }) {
  return (
    <table className="card-table">
      {columns && <thead><tr>{columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>}
      <tbody>{rows.slice(0, 12).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === "number" ? "egg-num" : undefined} data-long={typeof v === "string" && /\S{18,}/.test(v) ? "" : undefined}>{v}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** An older note written as lines of "Label: text" is shown as points too, so nothing stays a wall of text. */
function pointsFrom(text: string): { lead: string; items: CardItem[] } {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const items: CardItem[] = [];
  const lead: string[] = [];
  for (const line of lines) {
    const m = /^[-*•]?\s*([^:.]{2,40}):\s+(.+)$/.exec(line);
    if (m) items.push({ label: m[1]!.trim(), text: m[2]!.trim() }); else if (!items.length) lead.push(line); else items.push({ label: line });
  }
  return items.length >= 2 ? { lead: lead.join(" "), items } : { lead: text, items: [] };
}

/** A note is read at a glance: a short lead, then points, each with an icon and a colour that say what it means. Every word of it can be changed in place. */
function Note({ card }: { card: Card }) {
  const { text, items } = card.content;
  const parsed = items?.length ? { lead: text ?? "", items } : pointsFrom(text ?? "");
  // A note left empty goes.
  const leave = (next: string) => { if (!next && !parsed.items.length && !card.content.title) void del(`/api/cards/${card.id}`); };
  const point = (i: number, patch: Partial<CardItem>) => {
    const next = parsed.items.map((it, j) => (j === i ? { ...it, ...patch } : it)).filter((it) => it.label);
    saveCard(card, { text: parsed.lead, items: next });
  };
  return (
    <div className="card-note">
      {(parsed.lead || !parsed.items.length) && <Editable className="card-lead" multiline label="Text" onLeave={leave} value={parsed.lead} onSave={(lead) => saveCard(card, parsed.items.length ? { text: lead.slice(0, 1200), items: parsed.items } : { text: lead.slice(0, 1200) })} />}
      {parsed.items.length > 0 && (
        <ul className="card-points">
          {parsed.items.map((it, i) => (
            <li key={i} data-tone={it.tone ?? "blue"}>
              <span className="card-point-icon"><Icon name={it.icon} size={16} /></span>
              <span className="card-point-what">
                <Editable label="Point" value={it.label} onSave={(label) => point(i, { label: label.slice(0, 48) })} className="card-point-label" />
                {(it.text || it.text === "") && <Editable label="Detail" value={it.text} onSave={(t) => point(i, { text: t.slice(0, 110) || undefined })} />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A picture with a caption of a few words, or frames read in order: a story in scenes, an identity in its pieces. */
function Pictures({ card }: { card: Card }) {
  const rt = useEgg();
  const c = card.content;
  const src = (u: string) => (/^https?:|^\/|^data:/.test(u) ? u : rt.fileUrl(u));
  // A logo or a portrait is shown whole on a tint; a picture near the frame's own shape fills it.
  const fit = (e: SyntheticEvent<HTMLImageElement>) => { const i = e.currentTarget; const r = i.naturalWidth / (i.naturalHeight || 1); i.dataset.fit = r < 1.2 || r > 2 ? "whole" : "fill"; };
  if (c.frames?.length) return (
    <div className="card-frames" data-count={c.frames.length}>
      {c.frames.map((f, i) => <figure key={i} className="card-frame"><img src={src(f.url)} alt={f.text ?? ""} loading="lazy" draggable={false} onLoad={fit} />{f.text && <figcaption>{f.text}</figcaption>}</figure>)}
    </div>
  );
  if (!c.url) return null;
  return <figure className="card-picture"><img className="card-image" src={src(c.url)} alt={c.text ?? c.title ?? ""} draggable={false} onLoad={fit} />{c.text && <figcaption>{c.text}</figcaption>}</figure>;
}

function Body({ card }: { card: Card }) {
  const rt = useEgg();
  const c = card.content;
  const result = rt.useQuery(c.query);
  const address = `card:${card.id}`;
  switch (card.kind) {
    case "note": return <Note card={card} />;
    case "choice": return (
      <div className="card-choice">
        <div className="card-question">{c.question}</div>
        <div className="card-options"><Choices key={c.askId} options={c.options ?? []} several={c.several} doer={c.doer ? nameOf(rt.definition, c.doer) : undefined} onAnswer={(picks) => answer(c.askId ?? "", picks)} /></div>
      </div>
    );
    case "diagram": return c.mermaid ? <Diagram source={c.mermaid} /> : null;
    case "image": return <Pictures card={card} />;
    case "embed": return c.html ? <EmbedFrame html={c.html} rows={8} /> : null;
    case "file": return c.file ? <FilePreview file={c.file} title={c.title} rows={10} /> : null;
    case "chart": {
      const groups = result?.kind === "groups" ? result.groups : (c.rows ?? []).map((r) => ({ key: String(r[0]), label: String(r[0] ?? ""), value: r[1] != null && String(r[1]).trim() && Number.isFinite(Number(r[1])) ? Number(r[1]) : null }));
      const collection = c.query && rt.definition.collections[c.query.collection];
      const currency = chartCurrency(c.query, collection);
      const options = collection?.fields.find((f) => f.id === c.query?.group)?.options;
      return <div className="card-chart"><GroupsChart groups={groups} kind={c.chart ?? "bar"} height={210} currency={currency} options={options} target={c.target} /></div>;
    }
    case "view": case "table": {
      const view = typeof c.view === "string" ? rt.definition.views[c.view] : c.view ?? (c.query ? { id: `v_card_${card.id.replace(/[^a-z0-9]/g, "")}`, collection: c.query.collection, layout: "table" as const, fields: c.fields ?? [], filter: c.query.filter ?? null, sort: c.query.sort, layouts: {} } : undefined);
      const collection = view && rt.definition.collections[view.collection];
      if (view && collection) return <div className="card-view"><ViewBody view={view} collection={collection} address={address} rows="small" pinned={view.layout} /></div>;
      return c.rows ? <Rows columns={c.columns} rows={c.rows} /> : null;
    }
  }
}

/**
 * A card that is still being written. It holds the card's place and shimmers in the shape of what is coming,
 * so the wait is seen and nothing appears from nowhere. The title shows as soon as the agent has written it.
 */
export function PendingCardView({ pending, onMeasure }: { pending: PendingCard; onMeasure: (w: number, h: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(() => { const el = ref.current; if (el) onMeasure(el.offsetWidth, el.offsetHeight); });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const shape = pending.kind === "chart" ? "chart" : pending.kind === "table" || pending.kind === "view" ? "table" : pending.kind === "diagram" || pending.kind === "image" || pending.kind === "embed" || pending.kind === "file" ? "picture" : "note";
  return (
    <div className="card egg-surface" data-pending data-kind={pending.kind ?? "note"} ref={ref} aria-busy="true" aria-label={pending.title ?? "Drawing"}>
      <header className="card-head">{pending.title ? <span className="card-title">{pending.title}</span> : <span className="shim shim-title" />}</header>
      <div className="card-skeleton" data-shape={shape}>
        {shape === "note" && [0, 1, 2].map((i) => <div key={i} className="shim-point"><span className="shim shim-icon" /><span className="shim-lines"><span className="shim" style={{ width: `${[62, 78, 54][i]}%` }} /><span className="shim" style={{ width: `${[88, 70, 80][i]}%` }} /></span></div>)}
        {shape === "chart" && <div className="shim-bars">{[46, 78, 58, 92, 66, 38].map((h, i) => <span key={i} className="shim" style={{ height: `${h}%` }} />)}</div>}
        {shape === "table" && [0, 1, 2, 3].map((i) => <div key={i} className="shim-row"><span className="shim" /><span className="shim" /><span className="shim" /></div>)}
        {shape === "picture" && <span className="shim shim-picture" />}
      </div>
    </div>
  );
}

/** A hatchling's card the owner moved goes back to its place among the cards on its topic. */
function unplace(card: Card): void {
  const { at: _was, ...rest } = getState().cards.find((c) => c.id === card.id) ?? card;
  setState((s) => ({ cards: s.cards.map((c) => (c.id === card.id ? rest : c)) }));
  void post("/api/cards", { card: rest }).catch((e: Error) => toast(e.message));
}

export function CardView({ card, onMeasure }: { card: Card; onMeasure: (w: number, h: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(() => { const el = ref.current; if (el) onMeasure(el.offsetWidth, el.offsetHeight); });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const keep = () => void post<{ page: string }>("/api/promote", { card, target: "home" }).then(() => toast("Kept")).catch((e: Error) => toast(e.message));
  const keepable = card.kind !== "choice" && (card.kind !== "table" || !!card.content.query || !!card.content.view) && (card.kind !== "chart" || !!card.content.query);
  // A table of rows is as wide as its columns need, up to a limit; past it, long values wrap.
  const cols = card.kind === "table" && card.content.rows ? Math.max(card.content.columns?.length ?? 0, ...card.content.rows.map((r) => r.length)) : 0;
  // One link per site: three pages of the same site read as one source.
  const sites = [...new Map((card.content.sources ?? []).flatMap((u) => { try { return [[new URL(u).hostname.replace(/^www\./, ""), u] as const]; } catch { return []; } })).entries()].slice(0, 3);
  return (
    <div className="card egg-surface" data-kind={card.kind} style={cols ? { "--cols": cols } as CSSProperties : undefined} data-mine={card.at ? "" : undefined} data-tint={card.content.tint} ref={ref} data-egg-ref={`card:${card.id}`} data-egg-kind="card" data-egg-label={card.content.title ?? card.kind}>
      <header className="card-head" data-drag>
        <Editable className="card-title" label="Title" value={card.content.title ?? ""} onSave={(title) => saveCard(card, { title: title.slice(0, 60) })} />
        {card.kind !== "choice" && <span className="card-tools">
          <span className="card-grip" aria-hidden><Icon name="grip-vertical" size={13} /></span>
          {card.at && (card.by || card.topic) && <button type="button" className="egg-icon-button" aria-label="Back to its section" onClick={() => unplace(card)}><Icon name="corner-down-left" size={13} /></button>}
          {keepable && <button type="button" className="egg-icon-button" aria-label="Keep" onClick={keep}><Icon name="pin" size={13} /></button>}
          <button type="button" className="egg-icon-button" aria-label="Remove" onClick={() => void del(`/api/cards/${card.id}`)}><Icon name="x" size={13} /></button>
        </span>}
      </header>
      <Body card={card} />
      {sites.length ? <footer className="card-sources egg-ink-3">{sites.map(([host, u]) => <a key={host} className="egg-link" href={u} target="_blank" rel="noreferrer noopener">{host}</a>)}</footer> : null}
    </div>
  );
}
