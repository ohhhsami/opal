// The runtime blocks render against, built from the live stores.
import { type EggRuntime, RuntimeProvider } from "@egg/blocks";
import { display, type EggRecord, fieldOf, type QuerySpec, runQuery } from "@egg/schema";
import { eq } from "@tanstack/db";
import { useLiveQuery } from "@tanstack/react-db";
import { type ReactNode, useMemo } from "react";
import { get, post, upload } from "./api.ts";
import { setFocus } from "./focus.ts";
import { getState, go, talkTo, toast, useStore } from "./state.ts";
import { ops, records } from "./sync.ts";

const NONE: EggRecord[] = [];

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
export function labelOf(id: string): string {
  const r = records.get(id);
  const c = r && getState().definition.collections[r.collection];
  const title = c && fieldOf(c, c.title);
  return r && title ? display(r.data[title.id], title) || "Untitled" : id;
}

function useData(specs: Record<string, QuerySpec>): Record<string, unknown> {
  const all = useAll();
  const definition = useStore((s) => s.definition);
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
  const definition = useStore((s) => s.definition);
  return useMemo(() => { const c = spec && definition.collections[spec.collection]; return spec && c ? runQuery(spec, all, { collection: c, labelOf }) : undefined; }, [all, definition, spec]);
}

/** Sends a turn to a hatchling's thinker, with what the user is pointing at. */
export function ask(text: string, context?: string, hatchling?: string): void {
  const { focus, nav, definition } = getState();
  const where = [nav.room ? "The user is at home, in the room." : nav.page ? `The user is on the page "${definition.pages[nav.page]?.title}" (${nav.page}).` : "", nav.record ? `The record ${nav.record} is open.` : "", focus ? `They are pointing at ${focus.kind} "${focus.label}" (${focus.ref}).` : "", context ?? ""].filter(Boolean).join(" ");
  void post("/api/chat", { text, hatchling, context: where }).catch((e: Error) => toast(e.message));
}

export function EggProvider({ children, dark }: { children: ReactNode; dark: boolean }) {
  const definition = useStore((s) => s.definition);
  const proposals = useStore((s) => s.proposals);
  const growth = useStore((s) => s.growth);
  const activity = useStore((s) => s.activity);
  const rt: EggRuntime = {
    definition, useRecords, useRecord, useData, useQuery, labelOf, ops, proposals, growth, activity, toast, dark, ask, upload, setFocus,
    quickAdd: async (collection, line, fields, data) => { await post("/api/quickadd", { collection, line, fields, data }); },
    edit: async (changes, reason) => { await post("/api/definition", { changes, reason }); },
    structure: { preview: (action) => post("/api/structure/preview", action), apply: async (action) => { await post("/api/structure/apply", action); } },
    open: (t) => {
      if (t.stage) return go({ stage: "open" });
      if (t.talk) return talkTo(t.talk);
      if (t.growth) return go({ overlay: "growth", subject: t.growth });
      if (t.record) return go({ record: t.record, overlay: null });
      if (t.page) go({ room: false, page: t.page, record: null, overlay: null, stage: "closed" });
    },
    use: (key) => void post("/api/use", { key }).catch(() => undefined),
    search: async (text) => (await get<{ hits: never[] }>(`/api/search?q=${encodeURIComponent(text)}`)).hits,
    fileUrl: (id) => `/api/files/${encodeURIComponent(id)}`,
    decide: async (id, accept, comment) => { await post(`/api/proposals/${id}`, { accept, comment }); },
  };
  return <RuntimeProvider value={rt}>{children}</RuntimeProvider>;
}
