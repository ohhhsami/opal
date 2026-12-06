// Long cloud answers are readable files in the conversation where the owner asked.
import { assistantName, type BubbleAttachment } from "@egg/schema";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Egg } from "../egg.ts";
import { indexFilesSoon } from "../data/search-files.ts";

export function saveAnswer(egg: Egg, hatchling: string, run: string, answer: string): BubbleAttachment {
  // A retry after a crash reuses the same file.
  const id = "file_" + createHash("sha256").update(run).digest("hex");
  const name = assistantName(egg.definition.hatchlings[hatchling]) + " — reply.md";
  // Helpers write Markdown, and the conversation shows the file as it reads.
  const mime = "text/markdown";
  const size = Buffer.byteLength(answer);
  const existing = egg.db.get<BubbleAttachment>("SELECT id,name,mime,size FROM files WHERE id=? AND source=?", id, "hatchling:" + hatchling);
  if (existing) return existing;
  mkdirSync(join(egg.dir, "files"), { recursive: true });
  writeFileSync(join(egg.dir, "files", id), answer);
  egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES (?, ?, ?, ?, ?, ?)",
    id, name, mime, size, new Date().toISOString(), `hatchling:${hatchling}`);
  egg.db.run("INSERT OR REPLACE INTO artifact_origins(file,run) VALUES(?,?)", id, run);
  indexFilesSoon(egg.db, egg.dir);
  egg.stream.emit({ type: "personal" });
  return { id, name, mime, size };
}
