// An agent that edits files itself (Codex) reports each change as diffs on its tool call: a new file whole, a
// changed one as hunks. They become the same Write and MultiEdit inputs Claude's file tools give, so the mini
// window can show a new page as it lands and an edit as it is made.
import type { ToolCallUpdate } from "@agentclientprotocol/sdk";

export type DraftWrite = { path: string; name: "Write" | "MultiEdit"; input: Record<string, unknown> };

/** `inside` gives a path's place in the working folder, or null when it is outside. */
export function draftsOf(u: Pick<ToolCallUpdate, "content">, inside: (path: string) => string | null): DraftWrite[] {
  const files = new Map<string, { content?: string; edits: { old_string: string; new_string: string }[] }>();
  for (const c of u.content ?? []) {
    if (c.type !== "diff" || (c._meta as { kind?: unknown } | null | undefined)?.kind === "delete") continue;
    const path = inside(c.path)?.replace(/^[\\/]+/, "");
    if (!path) continue;
    const file = files.get(path) ?? { edits: [] };
    if (c.oldText == null) file.content = c.newText;
    else if (c.oldText) file.edits.push({ old_string: c.oldText, new_string: c.newText });
    files.set(path, file);
  }
  return [...files].flatMap(([path, f]): DraftWrite[] =>
    f.content !== undefined ? [{ path, name: "Write", input: { file_path: path, content: f.content } }]
      : f.edits.length ? [{ path, name: "MultiEdit", input: { file_path: path, edits: f.edits } }] : []);
}
