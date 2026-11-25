// Home is the room, and this is the little it says: for each module, what wants the user now and the actions
// they take most. A module's own numbers are on its overview page, one pick away.
import { Icon } from "@egg/blocks";
import { type EggRecord, moduleHome, modulesOf } from "@egg/schema";
import { tileColour } from "@egg/shell";
import { useLiveQuery } from "@tanstack/react-db";
import { talkTo, useStore } from "../state.ts";
import { records } from "../sync.ts";
import { FocusTile } from "./FocusTile.tsx";

export function HomeOverview() {
  const definition = useStore((s) => s.definition);
  const proposals = useStore((s) => s.proposals);
  const { data } = useLiveQuery((q) => q.from({ r: records }));
  const all = (data as EggRecord[] | undefined) ?? [];
  const moduleOf = (hatchling: string) => definition.hatchlings[hatchling]?.module;
  const modules = modulesOf(definition).map((m, i) => ({ ...m, color: tileColour(m.color, i), home: moduleHome(definition, m.id) })).filter((m) => m.home);
  const loose = proposals.filter((p) => !modules.some((m) => m.id === moduleOf(p.hatchling)));
  if (!modules.length && !loose.length) return null;
  return (
    <div className="home-overview">
      {modules.map((m) => <FocusTile key={m.id} m={{ ...m, home: m.home! }} all={all} proposals={proposals.filter((p) => moduleOf(p.hatchling) === m.id)} />)}
      {loose.length > 0 && (
        <button type="button" className="home-tile egg-surface" onClick={() => talkTo("h_first")}>
          <span className="home-tile-name"><Icon name="bell" size={16} /><span>Waiting</span></span>
          <span className="home-tile-stats"><span><b className="egg-num">{loose.length}</b><small>To approve</small></span></span>
        </button>
      )}
    </div>
  );
}
