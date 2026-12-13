import { MAX_PRIORITY_LENGTH, type OwnerProfile, type PriorityEdit } from "@egg/schema";
import { useRef, useState } from "react";
import { ApiError, get, post } from "../api.ts";
import { toast } from "../state.ts";
import { Seg } from "./LookFields.tsx";
import { Link } from "./Settings.tsx";

type Profile = OwnerProfile & { workspace: string };
const path = "/api/personal/priorities";

export function OwnerPriorities() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [previous, setPrevious] = useState<string>();
  const [label, setLabel] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const reset = () => { setPrevious(undefined); setLabel(""); };
  const open = async () => {
    setBusy(true);
    try { setProfile(await get<Profile>(path)); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  const edit = async (change: PriorityEdit) => {
    if (!profile || busy) return;
    setBusy(true);
    try {
      setProfile(await post<Profile>(path, { workspace: profile.workspace, revision: profile.revision, edit: change }));
      reset();
    } catch (e) {
      toast((e as Error).message);
      if (e instanceof ApiError && e.status === 409) { setProfile(null); reset(); }
    } finally { setBusy(false); }
  };
  return <Link icon="star" label="Priorities" state="For this workspace" ok={null} action={profile ? "Done" : "Edit"} busy={busy}
    onAction={() => { if (profile) { setProfile(null); reset(); } else void open(); }}>
    {profile && <>
      <div className="link-pick">
        <span>Learn from my requests</span>
        <Seg options={[{ id: "on", label: "On" }, { id: "off", label: "Off" }]} value={profile.learning ? "on" : "off"} busy={busy}
          onPick={value => { if ((value === "on") !== profile.learning) void edit({ op: "learn", on: value === "on" }); }} />
      </div>
      {profile.priorities.map(item => <div className="link-pick" key={item.label}>
        <span className="link-what"><strong>{item.label}</strong>
          <small>{item.source === "owner" ? "Set by you" : `From ${item.days} days of requests`}</small>
        </span>
        <button type="button" className="egg-button" aria-label={`Edit ${item.label}`} disabled={busy}
          onClick={() => { setPrevious(item.label); setLabel(item.label); input.current?.focus(); }}>Edit</button>
        <button type="button" className="egg-button" aria-label={`Remove ${item.label}`} disabled={busy}
          onClick={() => void edit({ op: "remove", previous: item.label })}>Remove</button>
      </div>)}
      <form className="link-form" onSubmit={e => { e.preventDefault(); if (label.trim()) void edit({ op: "save", label, previous }); }}>
        <input ref={input} className="well" aria-label={previous ? "Edit priority" : "Add priority"} placeholder="Add priority" value={label} maxLength={MAX_PRIORITY_LENGTH}
          onChange={e => setLabel(e.target.value)} disabled={busy} />
        {previous && <button type="button" className="egg-button" onClick={reset} disabled={busy}>Cancel</button>}
        <button type="submit" className="egg-button" disabled={busy || !label.trim()}>{previous ? "Save" : "Add"}</button>
      </form>
    </>}
  </Link>;
}
