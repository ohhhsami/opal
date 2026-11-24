import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import type { ShellCore } from "./core.ts";
import type { ShellPath, TravelTarget } from "./types.ts";

export const ShellContext = createContext<ShellCore | null>(null);

export function useEngine(): ShellCore {
  const engine = useContext(ShellContext);
  if (!engine) throw new Error("useShell and Panel must be inside <Room>");
  return engine;
}

export type Shell = { path: ShellPath; travel(target: TravelTarget): void; peek(panelId: string | null): void; fps: number };

/** The small API the rest of the app uses. It never touches the camera. */
export function useShell(): Shell {
  const engine = useEngine();
  const fps = useSyncExternalStore(engine.subscribeFps, engine.getFps, engine.getFps);
  return useMemo(
    () => ({ path: engine.path, travel: (t: TravelTarget) => engine.travel(t), peek: (id: string | null) => engine.peek(id), fps }),
    [engine, fps],
  );
}
