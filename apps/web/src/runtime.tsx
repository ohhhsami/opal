import { Folders } from "./personal/Folders.tsx";
import { openOriginal, usePersonal } from "./personal/store.ts";
import { turnScreen } from "./stage/screen.ts";
import { endLocalReply } from "./stage/local-reply.ts";
import type { LocalVoiceTurn, VoiceLine } from "@egg/schema";
// The runtime blocks render against, built from the live stores.
import { type EggRuntime, reveal, RuntimeProvider } from "@egg/blocks";
import { type BubbleAttachment, type Definition, display, type EggRecord, fieldOf, type QuerySpec, runQuery } from "@egg/schema";
import { eq } from "@tanstack/db";
import { useLiveQuery } from "@tanstack/react-db";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { ApiError, get, post, upload } from "./api.ts";
import { setFocus } from "./focus.ts";
import { getState, go, setState, talkTo, toast, useStore } from "./state.ts";
import { ops, records } from "./sync.ts";

const NONE: EggRecord[] = [];

/** The definition blocks read: the app's own, or one given for a part of the screen (the mini window's drafts). */
const Given = createContext<Definition | null>(null);
function useDefinition(): Definition {
  const own = useStore((s) => s.definition);
  return useContext(Given) ?? own;
}

function useRecords(collection: string): EggRecord[] {
  const { data } = useLiveQuery((q) => (collection ? q.from({ r: records }).where(({ r }) => eq(r.collection, collection)) : null));
  return (data as EggRecord[] | undefined) ?? NONE;
}

function useAll(): EggRecord[] {
  const { data } = useLiveQuery((q) => q.from({ r: records }));
  return (data as EggRecord[] | undefined) ?? NONE;
}

function useRecord(id: string | null | undefined): EggRecord | undefined {
  const { data } = useLiveQuery((q) => (id ? q.from({ r: records }).where(({ r }) => eq(r.id, id)) : null));
  return (data as EggRecord[] | undefined)?.[0];
}

/** The title of a record, for relations, chips and addresses. */
/**
 * The owner's answer to a waiting change. What comes back replaces the card, so one the page still showed after it
 * was settled elsewhere goes at once. One that is gone, already answered or no longer fits goes with a word why; any
 * other failure leaves it where it was, to try again.
 */
async function decide(id: string, accept: boolean, comment?: string, always?: boolean): Promise<void> {
  const settled = () => setState((s) => ({ proposals: s.proposals.filter((p) => p.id !== id) }));
  try {
    const p = await post<{ status: string }>(`/api/proposals/${id}`, { accept, comment, always });
    if (p.status !== "waiting") settled();
  } catch (e) {
    if (!(e instanceof ApiError) || ![404, 409, 422].includes(e.status)) throw e;
    settled();
    toast(e.message);
  }
}

/** The owner answered it some other way: it goes as stale, and no turn follows. One already gone goes quietly. */
async function answered(id: string): Promise<void> {
  try { await post(`/api/proposals/${id}/answered`, {}); }
  catch (e) { if (!(e instanceof ApiError) || e.status !== 404) throw e; }
  setState((s) => ({ proposals: s.proposals.filter((p) => p.id !== id) }));
}

export function labelOf(id: string): string {
  const r = records.get(id);
  const c = r && getState().definition.collections[r.collection];
  const title = c && fieldOf(c, c.title);
  return r && title ? display(r.data[title.id], title) || "Untitled" : id;
}

function useData(specs: Record<string, QuerySpec>): Record<string, unknown> {
  const all = useAll();
  const definition = useDefinition();
  return useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const [name, spec] of Object.entries(specs)) {
      const collection = definition.collections[spec.collection];
      if (!collection) continue;
      const result = runQuery(spec, all, { collection, labelOf });
      out[name] = result.kind === "value" ? result.value : result.kind === "rows" ? result.rows : result.groups;
    }
    return out;
  }, [all, definition, specs]);
}

function useQuery(spec: QuerySpec | undefined) {
  const all = useAll();
  const definition = useDefinition();
  return useMemo(() => { const c = spec && definition.collections[spec.collection]; return spec && c ? runQuery(spec, all, { collection: c, labelOf }) : undefined; }, [all, definition, spec]);
}

/** Sends a turn to a hatchling's thinker, with what the user is pointing at. `heard` is what they had read of a reply they spoke over. `goal`: kept at until it is reached. */
export function ask(text: string, context?: string, hatchling?: string, heard?: string, attachments?: BubbleAttachment[], goal?: boolean, voice?: LocalVoiceTurn, screen = turnScreen()): Promise<{ line?: VoiceLine | null; revision?: number } | undefined> {
  if (!voice) endLocalReply();
  const where = ["Current UI (labels and data from the owner's screen):", screen, context].filter(Boolean).join("\n");
  return post<{ line?: VoiceLine | null; revision?: number }>("/api/chat", { text, hatchling, voice: voice && { ...voice, screen }, context: where, heard, attachments: attachments?.map(({ id }) => ({ id })), ...(goal ? { goal: true } : {}) }).catch((e: Error) => { toast(e.message); return undefined; });
}

/** `definition` shows another definition than the app's own. `quiet` is for a picture of a screen: nothing in it is counted as use. */
export function EggProvider({ children, dark, definition: given, quiet }: { children: ReactNode; dark: boolean; definition?: Definition; quiet?: boolean }) {
  const own = useStore((s) => s.definition);
  const definition = given ?? own;
  const proposals = useStore((s) => s.proposals);
  const growth = useStore((s) => s.growth);
  const activity = useStore((s) => s.activity);
  const personal=usePersonal();
  const rt: EggRuntime = {
    catalogFolder: quiet || given ? undefined : (page,block) => {const root=personal.bindings[JSON.stringify([page,block])];return root!==undefined ? <Folders root={root}/> : null;},
    definition, useRecords, useRecord, useData, useQuery, labelOf, ops, proposals, growth, activity, toast, dark, ask, upload, setFocus,
    quickAdd: async (collection, line, fields, data) => { await post("/api/quickadd", { collection, line, fields, data }); },
    edit: async (changes, reason) => { await post("/api/definition", { changes, reason }); },
    structure: { preview: (action) => post("/api/structure/preview", action), apply: async (action) => { await post("/api/structure/apply", action); } },
    open: (t) => {
      if (t.item) return openOriginal(t.item);
      if (t.stage) return go({ stage: "open" });
      if (t.talk) return talkTo(t.talk);
      if (t.growth) return go({ overlay: "growth", subject: t.growth });
      // A kept file no page or record shows opens by itself.
      if (t.file) return openOriginal({kind:"file",id:t.file});
      // Opened at a place: the page or the record's design shows that block, and marks the words looked for.
      if (t.at && (t.page || t.record)) reveal({ page: t.record ? undefined : t.page, record: t.record, ...t.at });
      if (getState().nav.personal && (t.record || t.page)) return openOriginal(t.record?{kind:"record",id:t.record}:{kind:"page",id:t.page!});
      if (t.record) return go({ record: t.record, overlay: null });
      if (t.page) go({ room: false, page: t.page, record: null, overlay: null, stage: "closed" });
    },
    use: (key) => { if (!quiet) void post("/api/use", { key }).catch(() => undefined); },
    search: async (text) => (await get<{ hits: never[] }>(`/api/search?q=${encodeURIComponent(text)}`)).hits,
    searchDeeper: (text) => post<{ hits: never[]; words: string[] }>("/api/search/deeper", { q: text }),
    seen: quiet || given ? undefined : (at, said) => { void post("/api/search/seen", { ...at, ...said }).catch(() => undefined); },
    fileUrl: (id) => `/api/files/${encodeURIComponent(id)}`,
    decide: (id, accept, comment, always) => decide(id, accept, comment, always),
    answered,
  };
  return <Given.Provider value={given ?? null}><RuntimeProvider value={rt}>{children}</RuntimeProvider></Given.Provider>;
}
