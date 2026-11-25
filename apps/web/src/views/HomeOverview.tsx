// Home is the room, and this is the little it says: each module, how far it has grown and how much is in it.
// A module's own numbers are on its overview page, one pick away.
import { Icon, StageGlyph } from "@egg/blocks";
import { type EggRecord, moduleHome, modulesOf } from "@egg/schema";
import { useLiveQuery } from "@tanstack/react-db";
import { go, talkTo, useStore } from "../state.ts";
import { records } from "../sync.ts";

const WEEK = 7 * 24 * 60 * 60 * 1000;

export function HomeOverview() {
  const definition = useStore((s) => s.definition);
  const waiting = useStore((s) => s.proposals.length);
  const growth = useStore((s) => s.growth);
  const { data } = useLiveQuery((q) => q.from({ r: records }));
  const all = (data as EggRecord[] | undefined) ?? [];
  const since = Date.now() - WEEK;
  const modules = modulesOf(definition).map((m) => {
    const mine = all.filter((r) => m.collections.includes(r.collection));
    return { ...m, home: moduleHome(definition, m.id), total: mine.length, week: mine.filter((r) => Date.parse(r.createdAt) >= since).length };
  }).filter((m) => m.home);
  if (!modules.length && !waiting) return null;
  return (
    <div className="home-overview">
      {modules.map((m) => (
        <button type="button" key={m.id} className="home-tile egg-surface" onClick={() => go({ room: false, page: m.home!.id, record: null })}>
          <span className="home-tile-name"><Icon name={m.icon ?? "box"} size={16} /><span>{m.name}</span>{growth[m.id] && <StageGlyph stage={growth[m.id]!.stage} size={15} dot={growth[m.id]!.fresh} />}</span>
          <span className="home-tile-stats">
            <span><b className="egg-num">{m.total}</b><small>Records</small></span>
            <span><b className="egg-num">{m.week}</b><small>This week</small></span>
          </span>
        </button>
      ))}
      {waiting > 0 && (
        <button type="button" className="home-tile egg-surface" onClick={() => talkTo("h_first")}>
          <span className="home-tile-name"><Icon name="bell" size={16} /><span>Waiting</span></span>
          <span className="home-tile-stats"><span><b className="egg-num">{waiting}</b><small>To approve</small></span></span>
        </button>
      )}
    </div>
  );
}
