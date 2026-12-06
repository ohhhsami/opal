// Stable field IDs bind a source to the owner's workspace. Empty mappings explicitly opt out.
import { z } from "zod";
import { FieldId } from "./ids.ts";

export const places = ["calendar", "tasks", "inbox", "waiting", "passes", "lists", "curios", "folders"] as const;
export type PersonalPlace = (typeof places)[number];
export const placeNames: Record<PersonalPlace, string> = {
  calendar: "Calendar",
  tasks: "My Tasks",
  inbox: "Inbox",
  waiting: "Waiting",
  passes: "Passes",
  lists: "Lists",
  folders: "Folders",
  curios: "Curios",
};
export const personalTerms: Record<PersonalPlace, string[]> = {
  calendar: ["personal calendar", "schedule", "my schedule", "appointments", "agenda"],
  tasks: ["tasks", "to-do", "todos", "my deadlines"], inbox: ["messages", "mail", "my mail"],
  waiting: ["owed to me", "waiting for", "refunds", "deliveries"], passes: ["tickets", "vouchers", "pickup codes", "boarding passes"],
  lists: ["checklists", "my lists", "shopping lists"], curios: ["visual finds", "my interests", "shopping", "saved finds"],
  folders: ["file browser", "files", "my files", "desktop", "documents"],
};

const condition = z.strictObject({ field: FieldId, is: z.union([z.boolean(), z.string()]) });
export const PersonalMapping = z.strictObject({
  kind: z.enum(["calendar", "tasks", "waiting", "passes", "lists", "curios", "live"]),
  role: z.string().min(1).max(60).optional(),
  category: FieldId.optional(),
  owner: z.union([condition, z.literal("workspace")]),
  when: z.array(condition).default([]),
  title: FieldId.optional(),
  date: FieldId.optional(),
  end: FieldId.optional(),
  party: FieldId.optional(),
  curation: z
    .strictObject({
      kind: z.enum(["art", "story", "product"]),
      image: FieldId,
      url: FieldId,
      price: FieldId.optional(),
      publisher: FieldId.optional(),
    })
    .optional(),
  done: condition.optional(),
  original: FieldId.optional(),
  children: FieldId.optional(),
  checked: FieldId.optional(),
  mail: z.strictObject({ contact: FieldId, booking: FieldId, obligation: z.enum(["quote", "refund", "delivery", "reply"]) }).optional(),
  sameAs: FieldId.optional(),
  examples: z
    .object({
      include: z.record(FieldId, z.union([z.string(), z.boolean()])),
      exclude: z.record(FieldId, z.union([z.string(), z.boolean()])),
    })
    .optional(),
  identity: z.strictObject({ provider: z.string().min(1), account: FieldId, subject: FieldId }).optional(),
  repeat: z
    .strictObject({ days: z.number().int().min(1).max(366), zone: z.string().min(1), retainMissed: z.boolean().optional() })
    .optional(),
  activity: z
    .strictObject({ updated: FieldId, end: FieldId, sequence: FieldId, freshMinutes: z.number().positive().max(1440), terminal: condition })
    .optional(),
});
export type PersonalMapping = z.infer<typeof PersonalMapping>;
export type ItemRef = { kind: "record" | "page" | "view" | "file" | "thread" | "publication" | "conversation" | "curio"; id: string };
export type CatalogItem = ItemRef & { title: string; module?: string; mime?: string; preview?: string; publishedKind?: "site" | "document" | null };
export type Folder = { id: string; parent: string; name: string; revision: number };
export type PersonalRow = {
  key: string;
  kind: PersonalMapping["kind"] | "inbox";
  title: string;
  source: ItemRef;
  revision: string;
  latestUpdate?: string;
  context: string;
  bookingKey?: string;
  curio?: import("./curios.ts").Curio;
  feedback?: import("./curios.ts").CurioFeedback;
  date?: string;
  endsAt?: string;
  category?: string;
  tone?: import("./collection.ts").Option["tone"];
  original?: ItemRef;
  code?: string;
  party?: string;
  canComplete?: boolean;
  /** A task the owner ticked, kept in My Tasks until cleared. */
  checked?: boolean;
  evidence: ItemRef[];
  occurrence?: string;
  series?: string;
  repeat?: { days: number; zone: string };
  unread?: number;
  preview?: string;
  children?: { id: string; title: string; checked?: boolean; occurrence?: string; revision: string }[];
  mail?: { contact: string; booking: string; obligation: string; since?: string };
  fulfilled?: boolean;
  expires?: number;
  collapsed?: boolean;
  overdueCount?: number;
  thread?: string;
};
export type WorkspaceSummary = {
  workspace?: string;
  findingCurios?: boolean;
  interests?: string[];
  savedCurios?: string[];
  partialHistory?: boolean;
  rows: PersonalRow[];
  /** Ticked tasks kept until the owner clears them. Not in rows, so nothing counts them as open. */
  checkedTasks?: PersonalRow[];
  folders: Folder[];
  hasItems: boolean;
  hasDesktop?: boolean;
  hasCreations?: boolean;
  pins: PersonalPlace[];
  declinedViews?: PersonalPlace[];
  bindings: Record<string, string>;
};
