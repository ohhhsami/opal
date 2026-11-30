// Two runs that each add a module both change egg.json's list of modules, and git sees one clash in one file.
// It is not a real clash: merged by what it holds, both modules go in (plan/11-git-and-history.md).
// `base` is egg.json where the run began, `main` as it is now, `run` as the run left it. Null when the two
// really disagree: the same module or setting changed both ways.
type Json = Record<string, unknown>;
type Module = Json & { id: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function mergeEgg(baseText: string, mainText: string, runText: string): string | null {
  let base: Json, main: Json, run: Json;
  try { [base, main, run] = [JSON.parse(baseText), JSON.parse(mainText), JSON.parse(runText)] as Json[] as [Json, Json, Json]; } catch { return null; }
  const out: Json = { ...main };
  // Settings: what the run changed wins where main left it; both changing it differently is a clash.
  for (const key of new Set([...Object.keys(base), ...Object.keys(run)])) {
    if (key === "modules" || same(run[key], base[key])) continue;
    if (!same(main[key], base[key]) && !same(main[key], run[key])) return null;
    if (key in run) out[key] = run[key]; else delete out[key];
  }
  const list = (j: Json) => (Array.isArray(j.modules) ? (j.modules as Module[]) : []);
  const byId = (l: Module[]) => new Map(l.map((m) => [m.id, m]));
  const b = byId(list(base)), r = byId(list(run));
  const modules: Module[] = [];
  for (const m of list(main)) {
    const was = b.get(m.id), now = r.get(m.id);
    // The run removed it, and main had not changed it: it goes.
    if (was && !now) { if (!same(m, was)) return null; continue; }
    // The run changed it: its change wins where main left it alone.
    if (now && !same(now, was ?? null)) {
      if (was && !same(m, was) && !same(m, now)) return null;
      if (!was && !same(m, now)) return null;
      modules.push(now);
    } else modules.push(m);
  }
  // Modules the run added, in its order.
  const kept = new Set(modules.map((m) => m.id));
  for (const m of list(run)) if (!b.has(m.id) && !kept.has(m.id)) modules.push(m);
  if (Array.isArray(main.modules) || Array.isArray(run.modules)) out.modules = modules;
  return JSON.stringify(out, null, 2) + "\n";
}
