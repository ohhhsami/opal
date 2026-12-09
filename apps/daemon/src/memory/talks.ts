// The night pass over helpers' conversations (plan/17-conversation.md, Overnight handoff). A talk has no handoff and
// no new day: only its facts are kept, each tied to the talk and, when the talk is one helper's, to that helper.
import type { Bubble } from "@egg/schema";
import type { Services } from "../services.ts";
import { readNight } from "./read.ts";
import { keep } from "./store.ts";

const said = "kind='bubble' AND coalesce(json_extract(json,'$.source'),'chat')='chat' AND json_extract(json,'$.mark') IS NULL";
const after = (s: Services, talk: string) => {
  const cursor = s.egg.db.meta("night:read:" + talk);
  return cursor ? s.egg.db.get<{ seq: number }>("SELECT rowid AS seq FROM stage WHERE id=?", cursor)?.seq ?? 0 : 0;
};

/** Talks with owner words not read yet, said before the window closed. */
export function talksDue(s: Services, cutoff: Date): string[] {
  return s.egg.db.all<{ id: string }>("SELECT id FROM talks ORDER BY created_at").map(t => t.id).filter(id =>
    s.egg.db.get(`SELECT 1 FROM stage WHERE thread=? AND rowid>? AND at<? AND ${said} AND json_extract(json,'$.who')='user' LIMIT 1`, id, after(s, id), cutoff.toISOString()));
}

/** Reads one talk. `still` says whether nothing has happened meanwhile, checked again before anything is kept. */
export async function readTalk(s: Services, talk: string, signal: AbortSignal, still: () => boolean): Promise<void> {
  const db = s.egg.db;
  const rows = db.all<{ id: string; json: string }>(`SELECT id,json FROM stage WHERE thread=? AND rowid>? AND ${said} ORDER BY rowid`, talk, after(s, talk));
  if (!rows.length) return;
  const members = s.talks.get(talk)?.members ?? [];
  const helper = members.length === 1 ? members[0]! : null;
  const result = await readNight(s, rows.map(r => JSON.parse(r.json) as Bubble), [], "", signal);
  if (signal.aborted || !still()) return;
  db.transaction(() => {
    for (const m of result.facts) keep(db, { subject: m.subject, fact: m.fact, thread: talk, bubble: m.bubble, helper, by: "night",
      at: db.get<{ at: string }>("SELECT at FROM stage WHERE id=?", m.bubble)!.at });
    db.setMeta("night:read:" + talk, rows.at(-1)!.id);
  });
}
