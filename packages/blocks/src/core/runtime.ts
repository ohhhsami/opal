// What a block may ask of the app it is rendered in. The app provides it; blocks never reach past it.
import type { Card, Collection, Component, Definition, EggRecord, Field, Focus, GrowthRecord, Hatchling, Op, Page, Proposal, QueryResult, QuerySpec, SearchHit, SeenPage, View } from "@egg/schema";
import { createContext, useContext } from "react";

export type StructurePreview = { summary: string; destructive: boolean; columns: { before: string[]; after: string[] }; rows: { id: string; before: string[]; after: string[]; attention?: boolean }[]; suggestion?: { separator?: string } };
export type { SearchHit } from "@egg/schema";

export type EggRuntime = {
  catalogFolder?: (page:string,block:string) => React.ReactNode;
  definition: Definition;
  /** Live records of a collection. A hook: call it unconditionally. */
  useRecords: (collection: string) => EggRecord[];
  /** A live query result. A hook. */
  useQuery: (spec: QuerySpec | undefined) => QueryResult | undefined;
  /** All of a page's named queries at once, as its data model: a number, rows or groups per name. A hook. */
  useData: (specs: Record<string, QuerySpec>) => Record<string, unknown>;
  useRecord: (id: string | null | undefined) => EggRecord | undefined;
  labelOf: (recordId: string) => string;
  /** Changes data. Optimistic: views update at once. */
  ops: (ops: Op[], reason?: string) => Promise<void>;
  quickAdd: (collection: string, line: string, fields?: string[], data?: Record<string, unknown>) => Promise<void>;
  /** Whole-file changes to the definition, as the user. */
  edit: (changes: { path: string; content: string | null }[], reason: string) => Promise<void>;
  structure: { preview: (action: unknown) => Promise<StructurePreview>; apply: (action: unknown) => Promise<void> };
  /** `at` opens a page or a record at one place on it: a block, a page of a website, the words looked for. `file` shows a kept file by itself. */
  open: (target: { item?:import("@egg/schema").ItemRef; page?: string; record?: string; growth?: string; talk?: string; stage?: boolean; file?: string; at?: { block?: string; file?: string; find?: string[] } }) => void;
  /** Sends a turn to the hatchling. */
  ask: (text: string, context?: string, hatchling?: string) => void;
  setFocus: (focus: Omit<Focus, "at"> | null) => void;
  /** A light usage counter, for the growth review. */
  use: (key: string) => void;
  search: (text: string) => Promise<SearchHit[]>;
  /** Asked for when the words find too little: where what was meant may be, and other words for it. Left out where there is no agent to ask. */
  searchDeeper?: (text: string) => Promise<{ hits: SearchHit[]; words: string[] }>;
  /** An embed or a website on a page tells what is written on it, so search finds it. Left out where nothing is kept. */
  seen?: (at: { page: string; block: string }, said: SeenPage) => void;
  upload: (file: File) => Promise<{ id: string; name: string }>;
  fileUrl: (id: string) => string;
  proposals: Proposal[];
  /** `always`: accept, and stop being asked about this kind of thing by that hatchling. */
  decide: (id: string, accept: boolean, comment?: string, always?: boolean) => Promise<void>;
  /** The owner answered it some other way: it goes, and nothing reaches the hatchling. */
  answered?: (id: string) => Promise<void>;
  growth: Record<string, GrowthRecord>;
  activity: Record<string, string | null>;
  toast: (text: string) => void;
  dark: boolean;
};

const Ctx = createContext<EggRuntime | null>(null);
export const RuntimeProvider = Ctx.Provider;
export function useEgg(): EggRuntime {
  const rt = useContext(Ctx);
  if (!rt) throw new Error("Blocks render inside a RuntimeProvider");
  return rt;
}

/** Where a block is being rendered: which page, which record is in context, and the data model it binds to. */
export type SurfaceCtx = {
  page: Page | null;
  /** Address prefix, e.g. "page:p_orders" or "card:card_x". */
  address: string;
  model: { data: Record<string, unknown>; record: Record<string, unknown> };
  record: EggRecord | null;
  collection: Collection | null;
  /** May the user restructure this surface (pages yes, cards no). */
  editable: boolean;
  components: Map<string, Component>;
  /** Patches one component of the page in place. */
  patch: (componentId: string, props: Record<string, unknown>, reason?: string) => void;
  /** Replaces the component list: insert, move, duplicate, delete. */
  restructure: (components: Component[], reason: string, extra?: { path: string; content: string | null }[], data?: Page["data"]) => void;
  render: (id: string) => React.ReactNode;
  /** Drawn in the place of a block that is named but not written yet. */
  placeholder?: (id: string) => React.ReactNode;
  /** A deck on this surface fills its box and opens on this page first: a delivered record's title and facts. */
  deck?: { fill?: boolean; cover?: React.ReactNode };
  /** The page flows instead of folding into tabs: a delivered document or presentation. */
  flow?: boolean;
  /** Unique to this surface. Block ids repeat across surfaces (every page has a "root"), and a view transition
   *  with one name twice is aborted, so a block's transition name starts with this. */
  scope: string;
};

const SurfaceContext = createContext<SurfaceCtx | null>(null);
export const SurfaceProvider = SurfaceContext.Provider;
export function useSurface(): SurfaceCtx {
  const s = useContext(SurfaceContext);
  if (!s) throw new Error("Blocks render inside a Surface");
  return s;
}

/** What every collection layout receives. One collection, many presentations: only this component changes. */
export type LayoutProps = {
  view: View;
  collection: Collection;
  rows: EggRecord[];
  fields: Field[];
  /** Pixel height the layout must fit. It never grows the page. */
  height: number;
  address: string;
  /** Saves layout settings into the view file, e.g. { layouts: { board: { groupBy } } } or { sort }. */
  saveView: (patch: Partial<View>, reason: string) => void;
};

export type { Card, Collection, Definition, EggRecord, Field, Focus, GrowthRecord, Hatchling, Op, Page, Proposal, QueryResult, QuerySpec, View };
