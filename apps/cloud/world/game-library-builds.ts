// The workspace owns saved builds. While Games is open, ask Opal for their current state.
import type { GameBuild } from "@egg/schema/world";
import { onEgg, tellEgg } from "./api.ts";
import { askOf } from "./games-data.ts";

export function gameLibraryBuilds(changed: () => void) {
  const entries = new Map<string, GameBuild>();
  let selected = "";
  let serial = 0;
  let latest = 0;
  let visible = false;
  let timer = 0;
  let error = "";
  const current = () => entries.get(selected);
  const refresh = () => {
    tellEgg({ type: "egg:game-builds", n: ++serial, thread: visible ? selected || undefined : undefined });
  };
  const pending = new Map<string, number>();
  const accepted = new Set<string>();

  addEventListener("message", e => {
    const m = e.data;
    if (e.source !== parent || m?.type !== "egg:game-builds-result" || typeof m.n !== "number" || m.n <= latest) return;
    latest = m.n;
    if (!Array.isArray(m.builds)) {
      error = "Couldn’t load game builds";
      changed();
      return;
    }
    const recovered = !!error;
    error = "";
    const saved = new Set<string>();
    let dirty = false;
    for (const build of m.builds as GameBuild[]) {
      saved.add(build.id);
      accepted.add(build.id);
      const prior = entries.get(build.id);
      if (pending.has(build.id)) continue;
      if (!build.lines && prior?.lines) build.lines = prior.lines;
      if (JSON.stringify(prior) !== JSON.stringify(build)) { entries.set(build.id, build); dirty = true; }
    }
    for (const [id, build] of entries) {
      if (!saved.has(id) && !pending.has(id) && build.status !== "Not sent") { entries.delete(id); dirty = true; }
    }
    if (dirty || recovered) changed();
    schedule();
  });
  onEgg(m => {
    if (!entries.has(m.thread)) return;
    latest = serial;
    const left = (pending.get(m.thread) ?? 1) - 1;
    if (left > 0) pending.set(m.thread, left); else pending.delete(m.thread);
    if (m.state !== "failed") accepted.add(m.thread);
    if (m.state === "failed") {
      const build = entries.get(m.thread)!;
      entries.set(m.thread, { ...build, status: "Not sent", activity: m.error ?? "" });
      changed();
    }
    refresh();
  });
  function schedule() {
    clearInterval(timer);
    const busy = [...entries.values()].some(b => b.elapsed || ["Asked", "Queued", "Making", "Checking"].includes(b.status));
    if (visible || busy || pending.size) timer = window.setInterval(refresh, 3000);
  }
  refresh();
  return {
    current, selected: () => selected, all: () => [...entries.values()], error: () => error,
    open(id = "") {
      latest = serial;
      selected = id || `g${crypto.randomUUID().replaceAll("-", "")}`;
      refresh();
      changed();
    },
    send(text: string) {
      const prior = current();
      const first = !prior || (prior.status === "Not sent" && !accepted.has(selected));
      const ask = askOf(text, first);
      latest = serial;
      pending.set(selected, (pending.get(selected) ?? 0) + 1);
      const line = { id: crypto.randomUUID(), who: "you" as const, at: new Date().toISOString(), text };
      entries.set(selected, { id: selected, title: prior?.title ?? text, status: "Asked", activity: "", site: prior?.site ?? null, lines: [...(prior?.lines ?? []), line] });
      tellEgg({ type: "egg:ask", thread: selected, gameBuild: true, ...ask });
      changed();
    },
    visible(show: boolean) {
      visible = show;
      if (show) refresh();
      schedule();
    },
  };
}
