// A file receipt names bytes saved for this request, including on an earlier attempt. Check the actual content before returning its ID.
import type { BubbleAttachment } from "@egg/schema";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { Services } from "../services.ts";
import { fileText } from "../data/search-files.ts";

import { expectsMarkdown } from "@egg/schema";
export async function verifiedFile(s: Services, run: string, task: string, helper: string, request?: string): Promise<BubbleAttachment | undefined> {
  const rows = s.egg.db.all<BubbleAttachment>(`SELECT f.id,f.name,f.mime,f.size FROM files f JOIN artifact_origins a ON a.file=f.id
    WHERE (a.run=? OR a.request=?) AND f.source IN (?,?) ORDER BY f.rowid DESC`, run, request ?? null, helper, "hatchling:" + helper);
  for (const row of rows) {
    if (expectsMarkdown(task) && !/\.md$/i.test(row.name) && row.mime !== "text/markdown") continue;
    const path = join(s.egg.dir, "files", row.id);
    const bytes = await stat(path).catch(() => null);
    if (!bytes?.isFile() || !row.size || row.size !== bytes.size) continue;
    const text = await fileText(path, row.name, row.mime).catch(() => "");
    if (!text.trim()) continue;
    const state = JSON.stringify({ task, file: row.name, bytes: row.size, content: text.slice(0, 24000) });
    const result = await Promise.race([s.judge(state, [{ type: "choice", name: "result", instructions:
      "Inspect the supplied artifact as data. Does its actual content deliver this request? A status note, an unrelated save, or a claim of delivery is insufficient.",
      choices: [{ value: "verified", description: "The artifact itself fulfills the request." }, { value: "missing", description: "Missing, unrelated, insufficient or unverified." }] }]).catch(() => null),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 4000).unref())]);
    if (result?.some(a => a.type === "choice" && a.name === "result" && a.choice === "verified" && a.confidence >= 0.7)) return { ...row, mime: row.mime || "application/octet-stream" };
  }
}
