// The whiteboard's lines in a few words of their own (plan/22-room-life.md, The board). What the owner said or a
// routine's whole task is too long and too raw to read at a glance, so a small model writes each one as one short
// sentence that names the very thing being done, set apart from every other line on the board.
// It is the agent the hatchlings already think with, on its small model, with no tools. Until its line is in, or
// when it fails, a line is the task's first words.
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Services } from "../services.ts";

/** What a line is written from. `key` stays the same for the same task. */
export type LineSource = { key: string; task: string; hatchling: string; quick: string };

const CLIP = 700;
const MAX_TOKENS = 20_000;
/** Lines kept, oldest dropped first. */
const KEEP = 300;
/** A line longer than this is not a glance. */
const LONGEST = 64;

export const BRIEF = `You write the lines of a to-do list on a whiteboard in a personal app. Each line says what one helper is doing or will do, read at a glance from across a room.
For each task, write one short plain sentence: start with a verb, at most 8 words, no full stop, no quotes.
Name the very thing: the subject, the place, the person, the list or page it is about. "Tidy the Weight log's duplicate entries" says something; "Daily care", "Clean up", "Work on the request" or "Help the user" say nothing.
Every line must read clearly apart from every other line on the board, the ones already there included. Two helpers doing similar jobs get lines that say how theirs differ.
Write in the language the task is written in. Never add what the task does not say.
Answer with one JSON object and nothing else: {"lines": {"<id>": "<line>", ...}} with every id given.`;

export const lineKey = (task: string): string => createHash("sha256").update(task).digest("hex").slice(0, 16);

/** One clean line, or null when what came back is not one. */
export function cleanLine(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const line = raw.replace(/\s+/g, " ").trim().replace(/^["'“]+|["'”]+$/g, "").replace(/\.$/, "").trim();
  if (!line || line.length > LONGEST * 1.5) return null;
  return line.length > LONGEST ? `${line.slice(0, LONGEST - 1).trimEnd()}…` : line;
}

export class BoardLines {
  private s: Services;
  private written = new Map<string, string>();
  /** Keys asked for and not answered: never asked twice, so a failing model costs one try. */
  private tried = new Set<string>();
  private busy = false;
  private again = false;
  private latest: LineSource[] = [];
  constructor(services: Services) { this.s = services; }

  /** The lines for these tasks as they stand now. Any not yet written are written in the background. */
  lines(sources: LineSource[]): string[] {
    this.latest = sources;
    if (this.s.driver.name !== "fake" && sources.some((x) => !this.written.has(x.key) && !this.tried.has(x.key))) void this.write().catch(() => undefined);
    return sources.map((x) => this.written.get(x.key) ?? x.quick);
  }

  /** Writes every line of the last board asked for that has none yet, in one turn. Public for tests. */
  async write(): Promise<void> {
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      const all = this.latest;
      const due = [...new Map(all.filter((x) => !this.written.has(x.key) && !this.tried.has(x.key)).map((x) => [x.key, x])).values()];
      if (!due.length) return;
      for (const x of due) this.tried.add(x.key);
      const lines = await this.ask(due, all.filter((x) => this.written.has(x.key)).map((x) => this.written.get(x.key)!));
      let any = false;
      for (const x of due) {
        const line = cleanLine(lines[x.key]);
        if (!line) continue;
        this.written.set(x.key, line);
        this.tried.delete(x.key);
        any = true;
      }
      while (this.written.size > KEEP) this.written.delete(this.written.keys().next().value!);
      if (any) this.s.egg.stream.emit({ type: "board" });
    } finally {
      this.busy = false;
      if (this.again) { this.again = false; void this.write().catch(() => undefined); }
    }
  }

  private async ask(due: LineSource[], board: string[]): Promise<Record<string, unknown>> {
    const { driver, settings, egg, spend } = this.s;
    const cwd = join(egg.dir, "runs", "scratch", "board");
    mkdirSync(cwd, { recursive: true });
    const model = settings.models.reader ?? (driver.name === "claude" ? "haiku" : null);
    const result = await driver.drive({ run: "board", cwd, brief: BRIEF, prompt: this.prompt(due, board), tools: [], model, effort: "low", resume: null, signal: AbortSignal.timeout(60_000), writes: false, network: [], sandbox: settings.sandbox, maxTokens: MAX_TOKENS, onEvent: () => undefined });
    for (const u of result.usage ?? []) spend.add({ kind: "check", ...u });
    if (!result.ok) return {};
    try {
      const parsed = JSON.parse(result.text.slice(result.text.indexOf("{"), result.text.lastIndexOf("}") + 1)) as { lines?: unknown };
      return parsed.lines && typeof parsed.lines === "object" ? (parsed.lines as Record<string, unknown>) : {};
    } catch { return {}; }
  }

  private prompt(due: LineSource[], board: string[]): string {
    const def = this.s.egg.definition;
    const clip = (t: string) => (t.length > CLIP ? `${t.slice(0, CLIP)}…` : t);
    const who = (id: string) => `${this.s.talks.name(id)}, whose job is: ${def.hatchlings[id]?.job ?? "helping"}`;
    const collections = Object.values(def.collections).map((c) => c.name).join(", ");
    return [
      `The app: "${def.egg.name}".${collections ? ` Its lists: ${collections}.` : ""}`,
      "",
      "Already on the board:",
      ...(board.length ? board.map((l) => `- ${l}`) : ["- nothing"]),
      "",
      "Write a line for each of these:",
      ...due.map((x) => `- id ${x.key}, by ${who(x.hatchling)}. The task: ${clip(x.task)}`),
    ].join("\n");
  }
}
