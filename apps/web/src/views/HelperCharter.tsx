// A helper's four parts in its window (plan/56-helper-charter.md): the same four headings for every helper, each the
// owner's own text. Under Access, what the app read from it and holds the helper to. Labels only (E16).
import { useEgg } from "@egg/blocks";
import { ACCESS_ROW_IDS, ACCESS_ROWS, SHARED_APP_ROWS, type AccessLevel, CHARTER_PART_NAMES, CHARTER_PARTS, type CharterPart, charterOf, type FullCharter } from "@egg/schema";
import { useEffect, useState } from "react";
import { post } from "../api.ts";
import { toast } from "../state.ts";
import "./charter.css";

const HELD: [AccessLevel, string][] = [["do", "Shared"], ["ask", "Asks"], ["never", "Never"]];

export function HelperCharter({ id }: { id: string }) {
  const h = useEgg().definition.hatchlings[id];
  if (!h) return null;
  const c = charterOf(h);
  return (
    <div className="charter">
      {CHARTER_PARTS.map((part) => (
        <section className="charter-part" key={part} aria-label={CHARTER_PART_NAMES[part]}>
          <h3>{CHARTER_PART_NAMES[part]}</h3>
          <PartText id={id} part={part} text={c[part]} />
          {part === "access" && h.charter?.access && <Held levels={c.levels} />}
        </section>
      ))}
    </div>
  );
}

/** One part as plain text, saved when the owner leaves it. Emptied, it goes back to the kind's. */
function PartText({ id, part, text }: { id: string; part: CharterPart; text: string }) {
  const [draft, setDraft] = useState(text);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(text), [text]);
  const save = () => {
    if (draft.trim() === text.trim()) return;
    setBusy(true);
    void post<{ read: boolean }>(`/api/hatchlings/${id}/charter`, { part, text: draft })
      .then((r) => { if (!r.read) toast("Saved, not read into access"); })
      .catch((e: Error) => { toast(e.message); setDraft(text); })
      .finally(() => setBusy(false));
  };
  return (
    <textarea className="well charter-text" aria-label={CHARTER_PART_NAMES[part]} maxLength={1200} rows={3} disabled={busy}
      value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save} />
  );
}

/** What the app holds the helper to, as read from the owner's own access text. The kind's text already says it. */
function Held({ levels }: { levels: FullCharter["levels"] }) {
  const rows = HELD.map(([level, label]) => {
    const ids = level === "do" ? SHARED_APP_ROWS : ACCESS_ROW_IDS;
    return [label, ids.filter(r => levels[r] === level).map(r => ACCESS_ROWS[r].label)] as const;
  }).filter(([, l]) => l.length);
  if (!rows.length) return null;
  return <p className="charter-held">{rows.map(([label, l]) => <span key={label}><b>{label}</b> {l.join(", ")}</span>)}</p>;
}
