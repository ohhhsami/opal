// A full account should lead straight to a choice and back to the requested helper (E7, E9, E16).
import { Icon, PressNote, useEgg, usePressing } from "@egg/blocks";
import { assistantName, type ComputerUsage, type SetupTarget } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { del, get, post } from "../api.ts";
import { go, setState, useStore } from "../state.ts";

type Target = Extract<SetupTarget, { kind: "computers" }>;

export function CloudComputers({ target }: { target?: Target }) {
  const panel = useRef<HTMLDivElement>(null);
  const { definition } = useEgg();
  const [open, setOpen] = useState(!!target);
  const [usage, setUsage] = useState<ComputerUsage>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [id, setId] = useState("");
  const [action, setAction] = useState<"leave" | "merge">();
  const [into, setInto] = useState("");
  const k = usePressing();
  const helpers = definition.hatchlings;
  const roster = Object.keys(helpers).sort().join(",");
  const retry = target?.retry;
  const waiting = useStore(s => s.setups.some(p => p.id === retry));
  const requested = target && helpers[target.hatchling];
  useEffect(() => {
    if (!open) return;
    let live = true;
    setError("");
    setUsage(undefined);
    void get<ComputerUsage>("/api/cloud/computers").then(result => {
      if (live) setUsage(result);
    }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [open, refresh, roster]);

  useEffect(() => {
    if (open && (usage || error)) panel.current?.scrollIntoView({ block: "nearest" });
  }, [open, usage, error, action, id, into]);

  const reset = (next = "") => { setId(next); setAction(undefined); setInto(""); };
  const choices = (usage?.helpers ?? []).filter(x => x !== "h_first" && x !== target?.hatchling && (!helpers[x] || helpers[x].runs === "cloud+local"));
  const current = choices.includes(id) ? id : "";
  const from = helpers[current];
  const others = choices.filter(x => x !== current && helpers[x]);
  const release = () => k.press("release", async () => {
    await del(from ? `/api/hatchlings/${current}` : `/api/cloud/computers/${current}`);
    reset();
    setRefresh(v => v + 1);
  });
  const merge = () => k.press("merge", async () => {
    await post("/api/cloud/computers/merge", { from: current, into });
    reset();
    setState({ bell: true });
  });
  const again = () => k.press("retry", async () => {
    if (!requested) return;
    await post(retry ? `/api/setup/requests/${retry}/retry` : `/api/hatchlings/${requested.id}/computer`);
    go({ overlay: "hatchling", subject: requested.id });
  });

  return <div ref={panel} className="link-pick" data-wrap id="setup-computers">
    <button type="button" className="egg-button" aria-expanded={open} onClick={() => { reset(); setOpen(!open); }}>
      <Icon name="monitor" size={14} />Manage helpers{open && usage && ` · ${usage.used} of ${usage.limit} computers`}
    </button>
    {open && <>
      {error ? <><span role="alert">{error}</span><button className="egg-button" onClick={() => setRefresh(v => v + 1)}>Check again</button></> : !usage ? <span role="status">Checking computers…</span> : <>
        {usage.used > usage.helpers.length && <span>{usage.used - usage.helpers.length} on other copies of Opal</span>}
        {usage.helpers.includes("h_first") && <span>Opal · Chat channels</span>}
        {choices.length > 0 && <select className="egg-input" aria-label="Cloud helper" value={current} disabled={!!k.busy} onChange={e => reset(e.target.value)}>
          <option value="">Choose a helper</option>
          {choices.map(x => <option key={x} value={x}>{helpers[x] ? assistantName(helpers[x]) : `Saved computer · ${x}`}</option>)}
        </select>}
        {from && <span>{from.job}</span>}
        {current && !action && <div className="waiting-actions">
          {from && !!others.length && <button className="egg-button" onClick={() => setAction("merge")}>Merge…</button>}
          <button className="egg-button" onClick={() => setAction("leave")}>{from ? "Let go…" : "Release computer…"}</button>
        </div>}
        {current && action === "leave" && <>
          <span>{from ? "Stops work and removes this helper. Saved files stay." : "Stops this computer and keeps its files."}</span>
          <div className="waiting-actions">
            <button className="egg-button" disabled={!!k.busy} onClick={() => reset(current)}>Cancel</button>
            <button className="egg-button" data-tone="red" {...k.button("release")} onClick={release}>{from ? `Let ${assistantName(from)} go` : "Release computer"}</button>
          </div>
        </>}
        {from && action === "merge" && <>
          <select className="egg-input" aria-label="Helper to keep" value={into} disabled={!!k.busy} onChange={e => setInto(e.target.value)}>
            <option value="">Merge into…</option>
            {others.map(x => <option key={x} value={x}>{assistantName(helpers[x])}</option>)}
          </select>
          {others.includes(into) && <span>{helpers[into].job}</span>}
          <div className="waiting-actions">
            <button className="egg-button" disabled={!!k.busy} onClick={() => reset(current)}>Cancel</button>
            <button className="egg-button" data-tone="accent" {...k.button("merge")} disabled={!!k.busy || !others.includes(into)} onClick={merge}>Review merge</button>
          </div>
        </>}
      </>}
      {requested && (!retry || waiting) && !action && <button className="egg-button" data-tone="accent" {...k.button("retry")} onClick={again}>Retry setup · {assistantName(requested)}</button>}
      <PressNote p={k} />
    </>}
  </div>;
}
