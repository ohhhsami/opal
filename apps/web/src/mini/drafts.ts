// What a hatchling is writing, before it is part of the app. A run works in its own folder, and its pages and
// collections reach the definition only when the run ends. Until then the text of each file it writes is kept
// here as a draft, read as far as it goes, and laid over the definition wherever the work is being watched.
import { Collection, type Definition, Field, type Page, PAGE_KINDS, partialJson, QuerySpec, type RunEvent, serialise, View } from "@egg/schema";

export type DraftKind = "pages" | "collections" | "views";
/** `done` is false while the file is still being typed. */
export type Draft = { kind: DraftKind; id: string; text: string; by: string; done: boolean };

const FILE = /(?:^|\/)(pages|collections|views)\/([\w-]+)\.json$/;
const fileOf = (path: unknown): { kind: DraftKind; id: string } | null => {
  const m = typeof path === "string" ? FILE.exec(path) : null;
  return m ? { kind: m[1] as DraftKind, id: m[2]! } : null;
};

const put = (drafts: Draft[], next: Draft): Draft[] => [...drafts.filter((d) => d.kind !== next.kind || d.id !== next.id), next];

type Edit = { old_string?: unknown; new_string?: unknown; replace_all?: unknown };
function edited(text: string, edits: Edit[]): string | null {
  for (const e of edits) {
    if (typeof e.old_string !== "string" || typeof e.new_string !== "string" || !text.includes(e.old_string)) return null;
    text = e.replace_all ? text.split(e.old_string).join(e.new_string) : text.replace(e.old_string, () => e.new_string as string);
  }
  return text;
}

/** The drafts after a run event, or null when the event writes nothing that can be shown. */
export function drafted(drafts: Draft[], hatchling: string, event: RunEvent, definition: Definition): Draft[] | null {
  if (event.type === "tool_start") {
    const file = fileOf(event.hint?.path);
    if (!file || !event.hint?.text) return null;
    // Only a new thing is shown as it is typed. One that exists, in the app or as a finished draft, stays as it
    // is until its new text is whole: half of it would be less than what is already there.
    if (definition[file.kind][file.id] || drafts.some((d) => d.kind === file.kind && d.id === file.id && d.done)) return null;
    return put(drafts, { ...file, text: event.hint.text, by: hatchling, done: false });
  }
  if (event.type !== "tool_use") return null;
  const input = (event.input ?? {}) as { file_path?: unknown; path?: unknown; content?: unknown; edits?: unknown } & Edit;
  const file = fileOf(input.file_path ?? input.path);
  if (!file) return null;
  if (typeof input.content === "string") return put(drafts, { ...file, text: input.content, by: hatchling, done: true });
  // A change to part of a file is made to the draft if there is one, else to the file as the app has it.
  const edits = Array.isArray(input.edits) ? (input.edits as Edit[]) : input.old_string !== undefined ? [input] : null;
  if (!edits) return null;
  const before = drafts.find((d) => d.kind === file.kind && d.id === file.id)?.text ?? (definition[file.kind][file.id] ? serialise(definition[file.kind][file.id]) : null);
  const after = before === null ? null : edited(before, edits);
  return after === null ? null : put(drafts, { ...file, text: after, by: hatchling, done: true });
}

const text = (v: unknown, max: number): string | undefined => (typeof v === "string" && v ? v.slice(0, max) : undefined);

/** A page as far as it has been written. It need not be whole: blocks named and not yet written are simply absent. */
export function draftPage(id: string, raw: unknown): Page | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const components = (Array.isArray(r.components) ? r.components : []).filter((c): c is Page["components"][number] => !!c && typeof c === "object" && typeof (c as { id?: unknown }).id === "string" && typeof (c as { component?: unknown }).component === "string");
  const data: Page["data"] = {};
  if (r.data && typeof r.data === "object") for (const [name, spec] of Object.entries(r.data)) { const q = QuerySpec.safeParse(spec); if (q.success) data[name] = q.data; }
  return {
    id, title: text(r.title, 40) ?? "", icon: text(r.icon, 32), order: "m", module: text(r.module, 40), collection: text(r.collection, 50),
    kind: (PAGE_KINDS as readonly string[]).includes(r.kind as string) ? (r.kind as Page["kind"]) : "page", data, components,
  };
}

function draftCollection(id: string, raw: unknown): Collection | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const fields = (Array.isArray(r.fields) ? r.fields : []).flatMap((f) => { const p = Field.safeParse(f); return p.success ? [p.data] : []; });
  if (!fields.length) return null;
  // The title field is named before the fields are written: until it exists, the first field stands in.
  const title = fields.some((f) => f.id === r.title) ? (r.title as string) : fields[0]!.id;
  const parsed = Collection.safeParse({ id, name: text(r.name, 40) ?? "Untitled", icon: text(r.icon, 32), module: text(r.module, 40), title, fields });
  return parsed.success ? parsed.data : null;
}

/** The definition with every draft laid over it: what the app will be if the run's work is accepted. */
export function overlay(definition: Definition, drafts: Draft[]): Definition {
  if (!drafts.length) return definition;
  const out: Definition = { ...definition, collections: { ...definition.collections }, views: { ...definition.views }, pages: { ...definition.pages } };
  const of = (kind: DraftKind) => drafts.filter((d) => d.kind === kind).map((d) => ({ d, raw: partialJson(d.text) }));
  for (const { d, raw } of of("collections")) { const c = draftCollection(d.id, raw); if (c) out.collections[d.id] = c; }
  for (const { d, raw } of of("views")) {
    const v = View.safeParse({ ...(raw && typeof raw === "object" ? raw : {}), id: d.id });
    if (v.success && out.collections[v.data.collection]) out.views[d.id] = v.data;
  }
  for (const { d, raw } of of("pages")) { const p = draftPage(d.id, raw); if (p) out.pages[d.id] = p; }
  return out;
}
