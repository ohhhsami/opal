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
  const name = assistantName(egg.definition.hatchlings[hatchling]) + " — reply.txt";
  const mime = "text/plain";
  const size = Buffer.byteLength(answer);
  mkdirSync(join(egg.dir, "files"), { recursive: true });
  writeFileSync(join(egg.dir, "files", id), answer);
  egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES (?, ?, ?, ?, ?, ?)",
    id, name, mime, size, new Date().toISOString(), `hatchling:${hatchling}`);
  indexFilesSoon(egg.db, egg.dir);
  return { id, name, mime, size };
}
