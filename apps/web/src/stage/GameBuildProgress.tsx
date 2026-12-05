import type { GameBuild } from "@egg/schema/world";
import { useEffect, useState } from "react";
import { visit } from "../views/published/store.ts";
import { get } from "../api.ts";

/** Read the same saved build the world shows, including its outcome after a run leaves the live work list. */
export function GameBuildProgress({ talk }: { talk: string }) {
  const [build, setBuild] = useState<GameBuild | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { builds } = await get<{ builds: GameBuild[] }>(`/api/game-builds?only=1&talk=${encodeURIComponent(talk)}`);
        if (!closed) { setBuild(builds[0] ?? null); setOffline(false); }
      } catch { if (!closed) setOffline(true); }
      if (!closed) timer = setTimeout(refresh, 3000);
    }
    void refresh();
    return () => { closed = true; clearTimeout(timer); };
  }, [talk]);
  if (!build && !offline) return null;
  return <div className="game-build-progress">
    <div className="game-build-state" role="status">
      <strong data-active={!!build?.elapsed && !offline || undefined}>{offline ? "Progress unavailable" : build?.status}</strong>
      {!offline && build?.elapsed && <span aria-label="Elapsed time">{build.elapsed}</span>}
    </div>
    {!offline && build?.activity && <ol className="game-build-steps" aria-label="Recent activity">
      {build.previous?.map((step, i) => <li key={i}>{step}</li>)}<li aria-current="step">{build.activity}</li>
    </ol>}
    {build?.site && <button className="egg-button" type="button" onClick={() => void visit(build.site!, build.title)}>Open game</button>}
  </div>;
}
