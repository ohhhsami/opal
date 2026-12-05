import { createHash } from "node:crypto";
import { matches as matchesFilter, publicLink } from "@egg/schema";
import { mappingProblems } from "@egg/checker";
import type { Definition, Collection, EggRecord, ItemRef, PersonalMapping, PersonalRow } from "@egg/schema";
import { indexRecord } from "../data/search-index.ts";
import { getRecord } from "../data/records.ts";
import type { Egg } from "../egg.ts";
import { discover } from "./discover.ts";
import { day, instant, localDay, occurrences, type Window } from "./time.ts";

type Binding = { id: string; signature: string; mappings: string; status: string };
export type Fact = {
  row: PersonalRow;
  mapping: PersonalMapping;
  closed?: boolean;
  childIds?: string[];
  collection?: string;
  activity?: { sequence: number; terminal: boolean; updated: number; end: number };
};
const ref = (id: string): ItemRef => ({ kind: "record", id });
export const signature = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);
function firstId(value: unknown) {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v : v && typeof v === "object" && typeof v.id === "string" ? v.id : undefined;
}
function facts(c: Collection, r: EggRecord, m: PersonalMapping): Fact | undefined {
  const value = (id?: string) => (id ? r.data[id] : undefined);
  const matches = (p: PersonalMapping["when"][number]) => {
    const v = value(p.field);
    return (
      v === p.is || (p.is === false && v == null) || (p.is === "owner" && ["owner", "me", "you", "user"].includes(String(v).toLowerCase()))
    );
  };
  if (m.owner === "workspace") {
    const status = c.fields.find(f => !f.hidden && f.type === "select" && /^(status|booking status|appointment status)$/i.test(f.name));
    if (status?.options?.some(o => o.id === value(status.id) && /^(cancelled|canceled|declined|void)$/i.test(o.name))) return;
  }
  const terminal = m.activity && matches(m.activity.terminal);
  if ((m.owner !== "workspace" && !matches(m.owner)) || (!terminal && !m.when.every(matches))) return;
  const dateValue = value(m.date);
  const date = typeof dateValue === "string" ? dateValue : (dateValue as { start?: string } | null)?.start;
  const title = String(value(m.title ?? c.title) ?? "").trim();
  if (!title || (["calendar", "live"].includes(m.kind) && !date)) return;
  const account = m.identity && firstId(value(m.identity.account));
  const subject = m.identity && firstId(value(m.identity.subject));
  const identity = m.identity && account && subject ? [m.identity.provider, account, subject] : [firstId(value(m.sameAs)) ?? r.id];
  const key = JSON.stringify([m.kind, m.role ?? m.mail?.obligation ?? "", ...identity]);
  const row: PersonalRow = {
    key,
    kind: m.kind,
    title,
    context: c.name,
    source: ref(r.id),
    revision: r.updatedAt,
    evidence: [ref(r.id)],
    date,
    canComplete: m.kind === "tasks" && !!(m.done || m.repeat),
  };
  if (m.category) {
    const choice = c.fields.find((f) => f.id === m.category)?.options?.find((o) => o.id === value(m.category));
    if (choice) {
      row.category = choice.name;
      row.tone = choice.tone;
    }
  }
  if (m.kind === "calendar" && date) {
    const end = m.end ? value(m.end) : (dateValue as { end?: unknown } | null)?.end;
    if (typeof end === "string" && Number.isFinite(Date.parse(end)) && Date.parse(end) >= Date.parse(date)) row.endsAt = end;
  }
  if (m.curation) {
    const a = m.curation,
      url = publicLink(value(a.url)),
      media = value(a.image);
    const image =
      publicLink(media) ?? (Array.isArray(media) && firstId(media) ? "/api/files/" + encodeURIComponent(firstId(media)!) : undefined);
    if (!url || !image) return;
    if (image.startsWith("/api/files/")) row.original = { kind: "file", id: firstId(media)! };
    const price = value(a.price),
      currency = c.fields.find((f) => f.id === a.price)?.currency;
    row.curio = {
      kind: a.kind,
      url,
      image,
      title,
      publisher: String(value(a.publisher) ?? c.name),
      ...(a.kind === "product" && typeof price === "number" && price >= 0 && currency ? { price, currency } : {}),
    };
  }
  if (identity.length === 3) row.bookingKey = JSON.stringify(identity);
  if (m.mail && firstId(value(m.mail.contact)) && firstId(value(m.mail.booking)))
    row.mail = {
      contact: firstId(value(m.mail.contact))!,
      booking: firstId(value(m.mail.booking))!,
      obligation: m.mail.obligation,
      since: r.createdAt,
    };
  if (m.party) {
    row.party = String(value(m.party) ?? "").trim();
    if (!row.party || /^(me|user|owner|opal|helper)$/i.test(row.party)) return;
  }
  if (m.original) {
    const id = firstId(value(m.original));
    const f = c.fields.find((f) => f.id === m.original);
    if (id && f?.type === "text") row.code = id;
    else if (id) row.original = { kind: f?.type === "file" ? "file" : "record", id };
    if (m.kind === "passes" && !id) return;
  }
  const fact: Fact = { row, mapping: m, closed: !!m.done && matches(m.done) };
  if (m.owner === "workspace") fact.collection = c.id;
  if (m.children)
    fact.childIds = Array.isArray(value(m.children))
      ? (value(m.children) as unknown[]).filter((v): v is string => typeof v === "string")
      : [];
  if (m.activity) {
    const sequence = value(m.activity.sequence);
    const updated = Date.parse(String(value(m.activity.updated)));
    const end = Date.parse(String(value(m.activity.end)));
    if (typeof sequence !== "number" || !Number.isFinite(updated) || !Number.isFinite(end)) return;
    fact.activity = { sequence, updated, end, terminal: matches(m.activity.terminal) };
    row.expires = Math.min(end, updated + m.activity.freshMinutes * 60000);
    row.preview = new Date(updated).toISOString();
  }
  return fact;
}

export class WorkspaceIndex {
  readonly egg: Egg;
  private definition?: Definition;
  private bindings = new Map<string, PersonalMapping[]>();
  constructor(egg: Egg) {
    this.egg = egg;
  }
  get db() {
    return this.egg.db;
  }
  refresh() {
    const { db, egg } = this;
    const changed = this.definition !== egg.definition;
    if (!changed && !db.get("SELECT 1 FROM personal_dirty LIMIT 1")) return;
    db.transaction(() => {
      if (changed) {
        this.bindings.clear();
        const known = new Map(db.all<Binding>("SELECT * FROM personal_sources").map((r) => [r.id, r]));
        for (const c of Object.values(egg.definition.collections)) {
          const old = known.get(c.id);
          known.delete(c.id);
          const stamp = signature([
            6,
            Object.values(egg.definition.views).filter(v => v.collection === c.id && v.layout === "calendar"),
            c,
            c.personal?.mappings.map(
              (m) => m.children && egg.definition.collections[c.fields.find((f) => f.id === m.children)?.to ?? ""]?.fields,
            ),
          ]);
          const previous: PersonalMapping[] = JSON.parse(old?.mappings ?? "[]");
          const inferred = discover(c, egg.definition);
          const candidates = c.personal ? [
            ...c.personal.mappings,
            ...inferred.filter(m => m.kind === "calendar" && m.owner === "workspace" && !c.personal!.mappings.some(b => b.kind === "calendar")),
          ] : [
            ...inferred,
            ...previous.filter((m) => !inferred.some((n) => n.kind === m.kind) && old?.status === "discovered" && m.owner !== "workspace"),
          ];
          const mappings = candidates.filter((m) => !mappingProblems(c, m, egg.definition).length);
          this.bindings.set(c.id, mappings);
          if (stamp === old?.signature) continue;
          const status =
            mappings.length !== candidates.length
              ? "awaiting"
              : c.personal
                ? mappings.length
                  ? "mapped"
                  : "none"
                : mappings.length
                  ? "discovered"
                  : "awaiting";
          if (old && old.signature !== stamp) {
            for (const { id } of db.all<{ id: string }>("SELECT id FROM records WHERE collection=? AND deleted_at IS NULL", c.id)) {
              const record = getRecord(db, id);
              if (record) indexRecord(db, record, c);
            }
          }
          db.run("INSERT OR REPLACE INTO personal_sources VALUES(?,?,?,?)", c.id, stamp, JSON.stringify(mappings), status);
          db.run("INSERT OR IGNORE INTO personal_dirty SELECT id FROM records WHERE collection=?", c.id);
        }
        for (const id of known.keys()) {
          db.run("DELETE FROM personal_sources WHERE id=?", id);
          db.run("INSERT OR IGNORE INTO personal_dirty SELECT id FROM records WHERE collection=?", id);
        }
      }
      // A terminal update can be followed by a late replay before the next reader wakes.
      // Consume every committed live version, even when ordinary record updates coalesce.
      const head = db.get<{ seq: number }>("SELECT coalesce(max(seq),0) AS seq FROM journal")!.seq;
      const after = Number(db.meta("personal:journal") ?? 0);
      const live = [...this.bindings].filter(([, m]) => m.some((b) => b.activity)).map(([id]) => id);
      if (live.length && head > after)
        for (const v of db.all<{ snapshot: string }>(
          `SELECT after AS snapshot FROM journal WHERE seq>? AND seq<=?
        AND json_extract(after,'$.collection') IN (SELECT value FROM json_each(?)) ORDER BY seq`,
          after,
          head,
          JSON.stringify(live),
        )) {
          const r = JSON.parse(v.snapshot) as EggRecord,
            c = egg.definition.collections[r.collection];
          if (r.deletedAt || !c) continue;
          for (const m of this.bindings.get(c.id) ?? [])
            if (m.activity) {
              const f = facts(c, r, m);
              if (f) this.acceptActivity(f);
            }
        }
      db.setMeta("personal:journal", String(head));
      for (const { id } of db.all<{ id: string }>("SELECT id FROM personal_dirty")) {
        db.run("DELETE FROM personal_evidence WHERE source=?", id);
        const r = getRecord(db, id);
        if (!r || r.deletedAt) continue;
        const c = egg.definition.collections[r.collection];
        if (!c) continue;
        for (const [slot, m] of (this.bindings.get(c.id) ?? []).entries()) {
          const f = facts(c, r, m);
          if (!f) continue;
          const json = JSON.stringify(f);
          db.run("INSERT INTO personal_evidence VALUES(?,?,?,?)", id, slot, f.row.key, json);
          this.acceptActivity(f);
        }
      }
      db.run("DELETE FROM personal_dirty");
    });
    this.definition = egg.definition;
  }
  rows(w: Window): { row: PersonalRow; mapping: PersonalMapping }[] {
    this.refresh();
    const state = new Map(
      this.db
        .all<{ key: string; value: string }>("SELECT key,value FROM personal_state WHERE facet='occurrence'")
        .map((s) => [s.key, s.value]),
    );
    const candidates = this.db.all<{ facts: string }>(
      `SELECT e.facts FROM personal_evidence e WHERE NOT EXISTS(SELECT 1 FROM personal_state s WHERE s.key=e.subject AND facet='hidden') ORDER BY e.source,e.slot`,
    );
    const groups = new Map<string, { row: PersonalRow; mapping: PersonalMapping }>();
    const closed = new Set<string>();
    const recurringChildren = new Map<string, { key: string; checked: boolean }>();
    for (const { facts: json } of candidates) {
      let f: Fact = JSON.parse(json);
      if (f.closed) {
        closed.add(f.row.key);
        continue;
      }
      if (f.activity) {
        const live = this.db.get<{ facts: string; terminal: number; source: string }>(
          "SELECT * FROM personal_activity WHERE subject=?",
          f.row.key,
        );
        if (!live || live.terminal || live.source !== f.row.source.id) continue;
        f = JSON.parse(live.facts);
        if (
          w.now >= f.row.expires! ||
          w.now < instant(f.row.date!, w.zone) ||
          w.now < f.activity!.updated ||
          day(f.activity!.updated, w.zone) !== day(w.now, w.zone)
        )
          continue;
        f.row.collapsed = !!this.db.get("SELECT 1 FROM personal_state WHERE key=? AND facet='collapsed'", f.row.key);
      }
      if (f.collection) {
        const collection = this.egg.definition.collections[f.collection];
        if (!collection) continue;
        const views = Object.values(this.egg.definition.views).filter(v => v.collection === collection.id && v.layout === "calendar" &&
          (v.layouts.calendar?.date ?? collection.fields.find(field => !field.hidden && ["date","date-range"].includes(field.type))?.id) === f.mapping.date);
        if (views.length && views.every(v => v.filter)) {
          const record = getRecord(this.db, f.row.source.id);
          if (!record || !views.some(v => matchesFilter(record,v.filter,{collection,now:new Date(w.now)}))) continue;
        }
      }
      const original = f.row.original;
      if (original?.kind === "file" && f.row.curio && !this.db.get("SELECT 1 FROM files WHERE id=? AND mime LIKE 'image/%'", original.id))
        continue;
      if (original && (original.kind === "file" ? !this.db.get("SELECT id FROM files WHERE id=?", original.id) : !this.active(original.id)))
        continue;
      if (f.childIds) {
        f.row.children = f.childIds.flatMap((id) => {
          const rec = this.active(id);
          const col = rec && this.egg.definition.collections[rec.collection];
          if (
            !rec ||
            !col ||
            col.id !==
              this.egg.definition.collections[this.active(f.row.source.id)!.collection]?.fields.find((x) => x.id === f.mapping.children)?.to
          )
            return [];
          return [
            {
              id,
              title: String(rec.data[col.title] ?? col.name),
              revision: rec.updatedAt,
              checked: f.mapping.checked ? !!rec.data[f.mapping.checked] : undefined,
            },
          ];
        });
      }
      let shown: PersonalRow[];
      try {
        if (f.row.kind === "tasks" && f.mapping.repeat) {
          const current = occurrences(f.row, f.mapping.repeat, w, new Map())[0];
          if (current)
            recurringChildren.set(f.row.source.id, { key: current.key, checked: ["done", "skip"].includes(state.get(current.key) ?? "") });
        }
        shown = occurrences(f.row, f.mapping.repeat, w, state).filter((row) => {
          if (!row.date) return true;
          const d = localDay(row.date, w.zone);
          return row.kind === "calendar"
            ? (row.endsAt ? localDay(row.endsAt, w.zone) : d) >= w.start && d <= w.end
            : row.kind !== "passes" || d >= day(w.now, w.zone);
        });
      } catch {
        continue;
      }
      for (const row of shown) {
        const other = groups.get(row.key);
        if (other) other.row.evidence.push(row.source);
        else groups.set(row.key, { row, mapping: f.mapping });
      }
    }
    for (const { row } of groups.values())
      for (const child of row.children ?? []) {
        const occurrence = recurringChildren.get(child.id);
        if (occurrence && child.checked !== undefined) {
          child.occurrence = occurrence.key;
          child.checked = occurrence.checked;
        }
      }
    return [...groups.values()].filter(({ row }) => !closed.has(row.series ?? row.key));
  }
  private acceptActivity(f: Fact) {
    if (!f.activity) return;
    this.db.run(
      `INSERT INTO personal_activity VALUES(?,?,?,?,?) ON CONFLICT(subject) DO UPDATE SET sequence=excluded.sequence,
      terminal=excluded.terminal,source=excluded.source,facts=excluded.facts WHERE personal_activity.terminal=0 AND excluded.sequence>personal_activity.sequence`,
      f.row.key,
      f.activity.sequence,
      +f.activity.terminal,
      f.row.source.id,
      JSON.stringify(f),
    );
  }
  active(id: string) {
    const r = getRecord(this.db, id);
    return r && !r.deletedAt && this.egg.definition.collections[r.collection] ? r : undefined;
  }
  remember(key: string, facet: string, value: string) {
    this.db.run("INSERT OR REPLACE INTO personal_state VALUES(?,?,?)", key, facet, value);
  }
}
