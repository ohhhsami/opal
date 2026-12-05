// The game library reads the same make conversations and run records as the local stage.
import type { RunStatus } from "@egg/schema";
import type { GameBuild } from "@egg/schema/world";
import type { Services } from "./services.ts";

const labels: Record<RunStatus, string> = {
  queued: "Queued", running: "Making", checking: "Checking", waiting: "Waiting for you", paused: "Paused",
  done: "Run finished", failed: "Failed", stopped: "Stopped", "over-budget": "Over budget",
};
type Step = {
  talk: string; state: string; status: RunStatus | null; note: string | null;
  requestStatus: string | null; requestNote: string | null; publication: string | null;
};

/** Older game jobs were all titled "Game". Their original request stays in their own topic. */
export function gameTitle(s: Services, talk: string): string | undefined {
  if (!talk.startsWith("m.g")) return;
  const request = s.runs.topics.get(talk, talk)?.request;
  if (request?.startsWith("Make a game: ")) return request.slice("Make a game: ".length).trim();
}

export function gameBuilds(s: Services, selected: string | null, onlySelected = false): GameBuild[] {
  if (onlySelected && !selected) return [];
  const db = s.egg.db;
  const filter = onlySelected ? selected : null;
  const rows = db.all<{ id: string }>(`SELECT id FROM talks WHERE kind='make' AND id GLOB 'm.g*'
    AND (? IS NULL OR id=?) ORDER BY created_at DESC, rowid DESC`, filter, selected);
  if (!rows.length) return [];
  const work = Object.values(s.runs.workNow()).flat();
  const steps = db.all<Step>(`SELECT json_extract(w.input,'$.talk') AS talk, w.state, r.status, r.note,
    q.status AS requestStatus, q.note AS requestNote, m.value AS publication FROM work_steps w
    LEFT JOIN runs r ON r.id=w.run LEFT JOIN requests q ON q.id=w.id LEFT JOIN meta m ON m.key='published:' || w.run
    WHERE json_extract(w.input,'$.talk') GLOB 'm.g*' AND (? IS NULL OR json_extract(w.input,'$.talk')=?)
    ORDER BY w.rowid DESC`, filter, selected);
  const latest = new Map<string, Step>();
  const sites = new Map<string, string>();
  for (const step of steps) {
    if (!latest.has(step.talk)) latest.set(step.talk, step);
    const site = step.publication?.match(/\/s\/([A-Za-z0-9_-]+)(?:[?#/]|$)/)?.[1];
    if (site && !sites.has(step.talk)) sites.set(step.talk, site);
  }
  return rows.flatMap(({ id }) => {
    const title = gameTitle(s, id);
    if (!title) return [];
    const active = work.find(w => w.talk === id);
    const last = latest.get(id);
    const status = active?.status ?? (last?.state === "queued" ? "queued" : last?.status);
    let label = status ? labels[status] : "Saved";
    let activity = active?.line ?? "";
    if (!active && last) {
      if (last.requestStatus === "waiting") label = "Waiting for you";
      else if (last.state === "blocked" && (!status || status === "done")) label = "Needs attention";
      else if (status === "done" && last.publication) label = "Published";
      if (last.state === "blocked" || last.requestStatus === "waiting" || status === "failed" || status === "stopped")
        activity = last.requestNote || last.note || "";
    }
    const build: GameBuild = { id: id.slice(2), title, status: label, activity, site: sites.get(id) ?? null };
    if (active && ["queued", "running", "checking"].includes(active.status)) {
      const progress = s.runs.gameActivity(active.run);
      const start = s.runs.get(active.run)?.startedAt;
      if (start) {
        const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(start)) / 1000));
        build.elapsed = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
      }
      if (active.status === "running") build.activity = progress?.current || build.activity || "Starting Opal";
      if (progress && id === selected) build.previous = progress.previous;
    }
    if (!onlySelected && id === selected) build.lines = s.talks.bubbles(id).filter(b => !b.mark && b.text.trim()).map(b => ({
      id: b.id, who: b.who === "user" ? "you" : "hatchling", at: b.at, text: b.text.replace(/^Make a game: /, ""),
    }));
    return [build];
  });
}
