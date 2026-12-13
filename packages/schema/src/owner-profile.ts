import { z } from "zod";

export const MAX_PRIORITIES = 8;
export const MAX_PRIORITY_LENGTH = 80;
const label = z.string().trim().min(1).max(MAX_PRIORITY_LENGTH).transform(value => value.replace(/\s+/g, " "));
export const PriorityEdit = z.discriminatedUnion("op", [
  z.object({ op: z.literal("learn"), on: z.boolean() }),
  z.object({ op: z.literal("save"), label, previous: label.optional() }),
  z.object({ op: z.literal("remove"), previous: label }),
]);
export type PriorityEdit = z.infer<typeof PriorityEdit>;
export type Priority = { label: string; source: "owner" } | { label: string; source: "requests"; days: number };
export type OwnerProfile = { learning: boolean; revision: number; priorities: Priority[] };
