// Talking to Opal from a chat app. There are several: one row holds them all, and a chip picks one.
// What the owner types goes once to the cloud that holds the chat app, which keeps it: their own, else the shared
// one, and the row says which. Pairing is a code sent from the phone.
// One paired chat is the main channel: approval cards go there. The owner picks it in the row under the chips.
import { canBeMain, CHANNEL_INFO, CHANNELS, type ChannelName, type ChannelState } from "@egg/schema";
import { useEffect, useState } from "react";
import { del, get, post } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";

type Channel = ChannelState & { hook: string };
type Phone = { cloud: boolean; own: boolean; channels: Channel[]; main: ChannelName | null; reads: string[]; collections: { id: string; name: string }[] };

/** Where a key goes when the owner has no cloud of their own (plan/50-shared-reach.md). */
export const SHARED = "Kept on Opal's shared cloud";
/** The one line a form cannot say for itself. */
const NOTE: Partial<Record<ChannelName, string>> = {
  email: "Route the address to the worker egg-cloud",
  teams: "Give the bot this address",
  "google-chat": "Give the app this address",
  sms: "Each text is billed by Twilio",
  call: "Give OpenAI's webhook this address",
};

/** Where Telnyx sends a call, for an owner who sets Telnyx up by hand. Egg does it from the API key otherwise. */
const sipAddress = (project: string): string => `sip:${project.trim()}@sip.api.openai.com;transport=tls`;

/** Slack makes the whole app from this: the scopes, the events and where to send them. */
const slackApp = (hook: string): string => `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify({
  display_information: { name: "Opal" },
  features: { bot_user: { display_name: "Opal", always_online: true }, app_home: { messages_tab_enabled: true, messages_tab_read_only_enabled: false } },
  oauth_config: { scopes: { bot: ["chat:write", "im:history", "users:read"] } },
  settings: { event_subscriptions: { request_url: hook, bot_events: ["message.im"] }, interactivity: { is_enabled: true, request_url: hook }, socket_mode_enabled: false, token_rotation_enabled: false, org_deploy_enabled: false },
}))}`;

export function Channels({ requested }: { requested?: ChannelName }) {
  const [phone, setPhone] = useState<Phone | null>(null);
  const [picked, setPicked] = useState<ChannelName | null>(requested ?? null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const load = () => void get<Phone>("/api/channels").then(setPhone).catch(() => undefined);
  useEffect(load, []);
  const of = (name: ChannelName) => phone?.channels.find((c) => c.channel === name);
  // Singapore number setup is on hold. Keep pairing and removal available for configured calls.
  // Mail and calls are not there without a cloud of the owner's own: the daemon leaves them out.
  const visibleChannels = CHANNELS.filter((name) => !!of(name) && (name !== "call" || of(name)?.bot));
  const channel = picked && visibleChannels.includes(picked) ? of(picked) : undefined;
  const info = picked ? CHANNEL_INFO[picked] : null;
  const waiting = !!channel?.bot && !channel.paired;
  // While a code is on the screen, look for the chat that used it.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [waiting]);

  const ask = (which: string, work: () => Promise<Phone>, said?: string) => {
    if (busy) return;
    setBusy(which);
    void work().then((next) => { setPhone(next); setFields({}); if (said) toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(""));
  };
  const tick = (id: string) => {
    if (!phone) return;
    const reads = phone.reads.includes(id) ? phone.reads.filter((c) => c !== id) : [...phone.reads, id];
    setPhone({ ...phone, reads });
    void post<Phone>("/api/channels/reads", { collections: reads }).then(setPhone).catch((e: Error) => { toast(e.message); load(); });
  };
  const setMain = (name: ChannelName) => {
    if (!phone || phone.main === name) return;
    setPhone({ ...phone, main: name });
    void post<Phone>(`/api/channels/${name}/main`).then(setPhone).catch((e: Error) => { toast(e.message); load(); });
  };
  const pick = (name: ChannelName) => { setPicked(picked === name ? null : name); setFields({}); };
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => toast("Copied"), () => toast("Could not copy"));

  const paired = phone?.channels.filter((c) => c.paired) ?? [];
  // A phone call is rung, not written to, so it is never the main channel.
  const mains = paired.filter((c) => canBeMain(c.channel));
  const named = (c: Channel) => `${CHANNEL_INFO[c.channel].name}${mains.length > 1 && phone?.main === c.channel ? " (main)" : ""}`;
  const state = !phone ? "" : !phone.cloud ? "Set up the cloud first" : paired.length ? paired.map(named).join(", ") : "Not connected";
  const filled = !!info && info.fields.every((f) => (fields[f.key] ?? "").trim());

  return (
    <Link id="setup-channel" icon="message-circle" label="Chat" state={state} ok={paired.length ? true : null}>
      {phone?.cloud && (
        <div className="link-pick" data-wrap>
          <span className="link-chips">{visibleChannels.map((name) => <button type="button" key={name} className="chip" data-on={of(name)?.paired || undefined} aria-pressed={picked === name} onClick={() => pick(name)}>{CHANNEL_INFO[name].name}</button>)}</span>
        </div>
      )}
      {picked && info && channel && !channel.bot && (
        <form className="link-form" data-stack onSubmit={(e) => { e.preventDefault(); if (filled) ask("connect", () => post<Phone>(`/api/channels/${picked}`, { fields })); }}>
          {info.fields.map((f, i) => f.long
            ? <textarea key={f.key} className="well" rows={3} autoComplete="off" spellCheck={false} autoFocus={i === 0} placeholder={f.label} aria-label={f.label} value={fields[f.key] ?? ""} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
            : <input key={f.key} className="well" type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} autoFocus={i === 0} placeholder={f.label} aria-label={f.label} value={fields[f.key] ?? ""} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />)}
          <span>
            {info.hook && picked !== "slack" && <button type="button" className="egg-button" onClick={() => copy(channel.hook)}>Copy address</button>}
            {picked === "call" && <button type="button" className="egg-button" disabled={!/^proj_/.test((fields.project ?? "").trim())} onClick={() => copy(sipAddress(fields.project ?? ""))}>Copy SIP address</button>}
            <a className="egg-button" href={picked === "slack" ? slackApp(channel.hook) : info.setup} target="_blank" rel="noreferrer">{picked === "slack" ? "Make the app" : "Get them"}</a>
            <button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "connect" || undefined} disabled={!filled || !!busy}>Connect</button>
          </span>
        </form>
      )}
      {picked && channel && !channel.bot && (NOTE[picked] || !phone?.own) && <div className="link-busy"><span>{[NOTE[picked], phone?.own ? "" : SHARED].filter(Boolean).join(". ")}</span></div>}
      {picked && waiting && channel?.code && (
        <div className="link-pick">
          <span className="link-code" aria-label="Pairing code">{channel.code}</span>
          {channel.link && <a className="egg-button" data-tone="accent" href={channel.link} target="_blank" rel="noreferrer">{picked === "call" ? "Call" : `Open ${info!.name}`}</a>}
        </div>
      )}
      {picked && channel?.bot && (
        <div className="link-busy">
          <span>{channel.paired ? channel.bot : channel.code ? picked === "call" ? `Call ${channel.bot} and key the code` : `Send the code to ${channel.bot}` : "Code ran out"}</span>
          {waiting && !channel.code && <button type="button" className="egg-button" data-busy={busy === "code" || undefined} disabled={!!busy} onClick={() => ask("code", () => post<Phone>(`/api/channels/${picked}/pair`))}>New code</button>}
          <button type="button" className="egg-button" data-busy={busy === "remove" || undefined} disabled={!!busy} onClick={() => ask("remove", () => del<Phone>(`/api/channels/${picked}`), "Removed")}>Remove</button>
        </div>
      )}
      {mains.length > 0 && phone && (
        <div className="link-pick" data-wrap>
          <span>Main channel</span>
          <span className="link-chips" role="group" aria-label="Main channel">{mains.map((c) => <button type="button" key={c.channel} className="chip" aria-pressed={phone.main === c.channel} onClick={() => setMain(c.channel)}>{CHANNEL_INFO[c.channel].name}</button>)}</span>
        </div>
      )}
      {paired.length > 0 && phone?.own && phone.collections.length > 0 && (
        <div className="link-pick" data-wrap>
          <span>It may see, away from this Mac</span>
          <span className="link-chips">{phone.collections.map((c) => <button type="button" key={c.id} className="chip" aria-pressed={phone.reads.includes(c.id)} onClick={() => tick(c.id)}>{c.name}</button>)}</span>
        </div>
      )}
    </Link>
  );
}
