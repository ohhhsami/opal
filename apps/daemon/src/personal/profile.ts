// A workspace profile consists of the owner's choices and recent work they return to across days.
// The latter are read from the existing transcript, so deleting a conversation also removes its evidence.
import { MAX_PRIORITIES, type OwnerProfile, type Priority, type PriorityEdit } from "@egg/schema";
import type { Db } from "../data/db.ts";
import { HttpError } from "../http/router.ts";

const SETTINGS = "owner:priorities";
const DAY = 86_400_000;
const topics: [string, RegExp][] = [
  ["Calendar", /\b(calendar|meetings?|appointments?|agenda)\b/i],
  ["Email", /\b(emails?|gmail|outlook|inbox)\b/i],
  ["Code reviews", /\b(code reviews?|pull requests?|merge requests?)\b/i],
  ["Tasks", /\b(deadlines?|tasks?|to-dos?|checklists?|project boards?|linear)\b/i],
  ["Team messages", /\b(slack|team messages?|team chats?)\b/i],
  ["Documents", /\b(documents?|google (docs|drive)|notion)\b/i],
  ["Deliveries", /\b(deliver(y|ies)|shipments?|tracking numbers?)\b/i],
];

type Choices = { revision: number; learning: boolean; since: string; saved: string[]; muted: string[] };
function choices(db: Db): Choices {
  const saved = db.meta(SETTINGS);
  return saved ? JSON.parse(saved) : { revision: 0, learning: true, since: "", saved: [], muted: [] };
}

function learned(db: Db, settings: Choices, now: Date): Priority[] {
  const cutoff = new Date(now.getTime() - 30 * DAY).toISOString();
  const messages = db.all<{ at: string; text: string }>(
    `SELECT at, substr(coalesce(json_extract(json,'$.text'),''),1,500) AS text FROM stage
     WHERE kind='bubble' AND json_extract(json,'$.who')='user'
     AND coalesce(json_extract(json,'$.source'),'chat')='chat'
     AND json_extract(json,'$.mark') IS NULL AND json_extract(json,'$.channel') IS NULL
     AND at>? AND at<=? ORDER BY at DESC, rowid DESC LIMIT 80`,
    settings.since > cutoff ? settings.since : cutoff, now.toISOString(),
  );
  const days = new Map<string, Set<string>>();
  for (const { text, at } of messages) {
    // Count each topic once per local calendar day. Quoted mail and code pasted into a request are poor evidence.
    const request = text.split(/\n|`{3}/, 1)[0]?.trim() ?? "";
    if (request.startsWith(">")) continue;
    if (/\b(never|ignore|avoid|stop|exclude|without|do not|don['’]t)\b/i.test(request)) continue;
    const day = new Date(at).toDateString();
    for (const [label, match] of topics) {
      if (!match.test(request) || settings.muted.includes(label)) continue;
      const observed = days.get(label) ?? new Set<string>();
      observed.add(day);
      days.set(label, observed);
    }
  }
  return [...days].filter(([, dates]) => dates.size >= 2)
    .sort(([, a], [, b]) => b.size - a.size)
    .map(([label, dates]) => ({ label, days: dates.size, source: "requests" }));
}

export function ownerProfile(db: Db, now = new Date()): OwnerProfile {
  const state = choices(db);
  const priorities: Priority[] = state.saved.map(label => ({ label, source: "owner" }));
  if (state.learning && priorities.length < MAX_PRIORITIES) {
    const saved = new Set(state.saved.map(label => label.toLowerCase()));
    priorities.push(...learned(db, state, now).filter(topic => !saved.has(topic.label.toLowerCase())));
  }
  return { revision: state.revision, learning: state.learning, priorities: priorities.slice(0, MAX_PRIORITIES) };
}

export function profilePriorities(db: Db, now = new Date()): string[] {
  return ownerProfile(db, now).priorities.map(item => item.label);
}

export function editPriorities(db: Db, revision: number, edit: PriorityEdit, now = new Date()): OwnerProfile {
  return db.transaction(() => {
    const state = choices(db);
    if (state.revision !== revision) throw new HttpError(409, "Priorities changed. Try again.");
    if (edit.op === "learn") {
      if (state.learning !== edit.on) state.since = now.toISOString();
      state.learning = edit.on;
    } else {
      if (edit.previous !== undefined) {
        if (!profilePriorities(db, now).includes(edit.previous)) throw new HttpError(409, "This priority has changed.");
        state.saved = state.saved.filter(label => label !== edit.previous);
        const previous = edit.previous.toLowerCase();
        const topic = topics.find(([label]) => label.toLowerCase() === previous);
        if (topic && !state.muted.includes(topic[0])) state.muted.push(topic[0]);
      }
      if (edit.op === "save") {
        state.saved = state.saved.filter(label => label.toLowerCase() !== edit.label.toLowerCase());
        if (state.saved.length >= MAX_PRIORITIES) throw new HttpError(400, `Keep up to ${MAX_PRIORITIES} priorities`);
        state.saved.unshift(edit.label);
      }
    }
    state.revision++;
    db.setMeta(SETTINGS, JSON.stringify(state));
    return ownerProfile(db, now);
  });
}
