// A proposal is the evidence joining a cloud file to its local import. Both halves derive the same ID.
import { FilePayload, type LibraryFile } from "@egg/schema";
import type { Sql } from "./sql.ts";

export async function registeredFiles(sql: Sql, helper: string): Promise<(LibraryFile & { original: string; ambiguous: boolean })[]> {
  const rows = sql.exec<{key: string; payload: string; at: string}>("SELECT key,payload,at FROM inbox WHERE kind='file' ORDER BY seq DESC");
  const seen = new Set<string>();
  const files = rows.flatMap(row => {
    const parsed = FilePayload.safeParse(JSON.parse(row.payload));
    if (!parsed.success) return [];
    const file = parsed.data;
    const ambiguous = !file.snapshot && seen.has(file.key);
    seen.add(file.key);
    return [{ proposal: row.key, original: file.key, key: file.snapshot ?? file.key, at: row.at, name: file.name, size: file.size, mime: file.mime, ambiguous }];
  });
  return Promise.all(files.map(async ({ proposal, ...file }) => {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([helper, proposal])));
    const id = "file_" + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
    return { ...file, id };
  }));
}
