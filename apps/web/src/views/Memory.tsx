// What Opal and the helpers keep about the owner (plan/17-conversation.md, Overnight handoff): newest first,
// searched, corrected and removed here. Labels and data only (E16).
import { Icon } from "@egg/blocks";
import { useEffect, useState } from "react";
import { del, get, put } from "../api.ts";
import { toast } from "../state.ts";
import "./memory.css";

type Kept = { id: number; subject: string; fact: string; at: string; who: string; by: string };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Row({ m, onSaved, onGone }: { m: Kept; onSaved: (m: Kept) => void; onGone: () => void }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState(m.subject);
  const [fact, setFact] = useState(m.fact);
  const [busy, setBusy] = useState(false);
  const shut = () => { setOpen(false); setSubject(m.subject); setFact(m.fact); };
  const save = () => {
    if (busy || !subject.trim() || !fact.trim()) return;
    setBusy(true);
    put<{ memory: Kept }>(`/api/memories/${m.id}`, { subject, fact }).then((r) => { onSaved(r.memory); setOpen(false); }, (e: Error) => toast(e.message)).finally(() => setBusy(false));
  };
  const remove = () => { if (!busy) { setBusy(true); del(`/api/memories/${m.id}`).then(onGone, (e: Error) => { toast(e.message); setBusy(false); }); } };
  if (open) return (
    <li className="memory memory-open">
      <form className="memory-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input className="well" aria-label="Subject" maxLength={100} value={subject} onChange={(e) => setSubject(e.target.value)} />
        <textarea className="well memory-fact-input" aria-label="Fact" maxLength={500} rows={3} autoFocus value={fact} onChange={(e) => setFact(e.target.value)} />
        <div className="memory-actions">
          <button type="button" className="egg-button" disabled={busy} onClick={shut}>Cancel</button>
          <button type="submit" className="egg-button" data-tone="accent" data-busy={busy || undefined} disabled={busy || !subject.trim() || !fact.trim()}>Save</button>
        </div>
      </form>
    </li>
  );
  return (
    <li className="memory">
      <div className="memory-text">
        <span className="memory-subject">{m.subject}</span>
        <span className="memory-fact">{m.fact}</span>
        <span className="memory-meta">{m.who} · {day(m.at)}</span>
      </div>
      <div className="memory-tools">
        <button type="button" className="memory-tool" aria-label="Edit" title="Edit" onClick={() => setOpen(true)}><Icon name="pen" size={15} /></button>
        <button type="button" className="memory-tool" aria-label="Remove" title="Remove" disabled={busy} onClick={remove}><Icon name="trash-2" size={15} /></button>
      </div>
    </li>
  );
}

export function Memory() {
  const [q, setQ] = useState("");
  const [kept, setKept] = useState<Kept[] | null>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => get<{ memories: Kept[] }>(`/api/memories?q=${encodeURIComponent(q)}`).then((r) => { if (live) setKept(r.memories); }, (e: Error) => toast(e.message)), q ? 180 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <section className="group memory-page">
      <label className="memory-search">
        <Icon name="search" size={15} />
        <input className="well" type="search" placeholder="Search" aria-label="Search memory" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {kept && !kept.length && <p className="memory-none">{q ? "No matches" : "Nothing kept yet"}</p>}
      {!!kept?.length && (
        <ul className="memory-list">
          {kept.map((m) => <Row key={m.id + m.at} m={m} onSaved={(n) => setKept((all) => all && [n, ...all.filter((x) => x.id !== n.id)])} onGone={() => setKept((all) => all && all.filter((x) => x.id !== m.id))} />)}
        </ul>
      )}
    </section>
  );
}
