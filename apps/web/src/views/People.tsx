// People a hatchling may message besides the owner (plan/30-reaching-others.md). The owner adds each one, on a
// connected channel: by address where the bot may write first, else by an invite the person opens themselves.
import { CHANNEL_INFO, CONTACT_ADDRESS, type ChannelName, type ChannelState, type People as PeopleState } from "@egg/schema";
import { useEffect, useState } from "react";
import { del, get, post, put } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";

export function People() {
  const [people, setPeople] = useState<PeopleState | null>(null);
  const [channels, setChannels] = useState<ChannelName[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [owner, setOwner] = useState("");
  const [form, setForm] = useState<{ name: string; channel: ChannelName | null; address: string }>({ name: "", channel: null, address: "" });
  const [busy, setBusy] = useState("");
  const load = () => {
    void get<PeopleState>("/api/people").then(setPeople).catch(() => undefined);
    void get<{ channels: ChannelState[] }>("/api/channels").then((r) => setChannels(r.channels.filter((c) => !!c.bot).map((c) => c.channel))).catch(() => undefined);
  };
  useEffect(load, []);
  const contact = people?.contacts.find((c) => c.id === picked) ?? null;
  // While an invite waits, look for the person joining.
  useEffect(() => {
    if (!contact?.invite) return;
    const t = setInterval(() => void get<PeopleState>("/api/people").then(setPeople).catch(() => undefined), 4000);
    return () => clearInterval(t);
  }, [contact?.invite?.code]);

  const ask = (which: string, work: () => Promise<PeopleState>, said?: string, then?: () => void) => {
    if (busy) return;
    setBusy(which);
    void work().then((next) => { setPeople(next); then?.(); if (said) toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(""));
  };
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => toast("Copied"), () => toast("Could not copy"));

  if (!people || !channels.length) return null;
  const rule = form.channel ? CONTACT_ADDRESS[form.channel] : undefined;
  const canAdd = !!form.name.trim() && !!form.channel;
  const state = people.contacts.length ? people.contacts.map((c) => c.name).join(", ") : "Nobody";

  return (
    <Link icon="users" label="People" state={state} ok={people.contacts.some((c) => !!c.address) ? true : null}>
      {!people.owner ? (
        <form className="link-form" onSubmit={(e) => { e.preventDefault(); if (owner.trim()) ask("owner", () => put<PeopleState>("/api/people", { owner: owner.trim() })); }}>
          <input className="well" autoComplete="name" placeholder="Your name" aria-label="Your name" value={owner} onChange={(e) => setOwner(e.target.value)} />
          <button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "owner" || undefined} disabled={!owner.trim() || !!busy}>Save</button>
        </form>
      ) : (
        <div className="link-pick" data-wrap>
          <span className="link-chips">
            {people.contacts.map((c) => <button type="button" key={c.id} className="chip" data-on={!!c.address || undefined} aria-pressed={picked === c.id} onClick={() => { setPicked(picked === c.id ? null : c.id); setAdding(false); }}>{c.name}</button>)}
            <button type="button" className="chip" aria-label="Add someone" aria-pressed={adding} onClick={() => { setAdding(!adding); setPicked(null); }}>+</button>
          </span>
        </div>
      )}
      {adding && people.owner && (
        <form className="link-form" data-stack onSubmit={(e) => {
          e.preventDefault();
          if (canAdd) ask("add", () => post<PeopleState>("/api/people", { name: form.name.trim(), channel: form.channel, ...(form.address.trim() ? { address: form.address.trim() } : {}) }), undefined, () => { setAdding(false); setForm({ name: "", channel: null, address: "" }); });
        }}>
          <input className="well" autoFocus autoComplete="off" placeholder="Name" aria-label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <span className="link-chips">{channels.map((ch) => <button type="button" key={ch} className="chip" aria-pressed={form.channel === ch} onClick={() => setForm({ ...form, channel: ch, address: "" })}>{CHANNEL_INFO[ch].name}</button>)}</span>
          {rule && <input className="well" autoComplete="off" spellCheck={false} placeholder={`${rule.label}, or leave empty to invite`} aria-label={rule.label} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />}
          <span><button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "add" || undefined} disabled={!canAdd || !!busy}>Add</button></span>
        </form>
      )}
      {contact && (
        <>
          {contact.invite && (
            <div className="link-pick">
              <span className="link-code" aria-label="Invite code">{contact.invite.code}</span>
              {contact.invite.link && <button type="button" className="egg-button" onClick={() => copy(contact.invite!.link!)}>Copy link</button>}
            </div>
          )}
          {contact.last && <div className="link-busy"><span>{contact.last.dir === "in" ? contact.name : "Sent"}: {contact.last.text}</span></div>}
          <div className="link-busy">
            <span>{CHANNEL_INFO[contact.channel].name}{contact.address ? "" : contact.invite ? ", send them the invite" : ", invite ran out"}</span>
            {!contact.address && !contact.invite && <button type="button" className="egg-button" data-busy={busy === "invite" || undefined} disabled={!!busy} onClick={() => ask("invite", () => post<PeopleState>(`/api/people/${contact.id}/invite`))}>New invite</button>}
            <button type="button" className="chip" aria-pressed={contact.always} data-busy={busy === "always" || undefined} disabled={!!busy} onClick={() => ask("always", () => put<PeopleState>(`/api/people/${contact.id}`, { name: contact.name, channel: contact.channel, always: !contact.always }))}>Always</button>
            <button type="button" className="egg-button" data-busy={busy === "remove" || undefined} disabled={!!busy} onClick={() => ask("remove", () => del<PeopleState>(`/api/people/${contact.id}`), "Removed", () => setPicked(null))}>Remove</button>
          </div>
        </>
      )}
    </Link>
  );
}
