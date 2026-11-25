// Talking to the first hatchling from a chat app. The bot's token is typed here once and goes to the owner's own
// cloud, which keeps it. Pairing is a code: open the link on the phone, or send the six characters to the bot.
import { useEffect, useState } from "react";
import { del, get, post } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";

type Channel = { channel: "telegram"; bot: string | null; paired: boolean; code: string | null; codeExpiresAt: string | null };
type Phone = { cloud: boolean; channels: Channel[]; reads: string[]; collections: { id: string; name: string }[] };

export function Channels() {
  const [phone, setPhone] = useState<Phone | null>(null);
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => void get<Phone>("/api/channels").then(setPhone).catch(() => undefined);
  useEffect(load, []);
  const telegram = phone?.channels.find((c) => c.channel === "telegram");
  const waiting = !!telegram?.bot && !telegram.paired;
  // While a code is on the screen, look for the chat that used it.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [waiting]);

  const ask = (work: Promise<Phone>, said?: string) => {
    setBusy(true);
    void work.then((next) => { setPhone(next); setOpen(false); setToken(""); if (said) toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(false));
  };
  const tick = (id: string) => {
    if (!phone) return;
    const reads = phone.reads.includes(id) ? phone.reads.filter((c) => c !== id) : [...phone.reads, id];
    setPhone({ ...phone, reads });
    void post<Phone>("/api/channels/reads", { collections: reads }).then(setPhone).catch((e: Error) => { toast(e.message); load(); });
  };

  const state = !phone ? "" : !phone.cloud ? "Set up the cloud first" : !telegram?.bot ? "Not connected" : telegram.paired ? `@${telegram.bot}` : telegram.code ? "Waiting for your phone" : "Code ran out";
  const action = !phone?.cloud || open || busy ? undefined : !telegram?.bot ? "Connect" : telegram.paired ? "Remove" : telegram.code ? undefined : "New code";
  const onAction = () => {
    if (!telegram?.bot) return setOpen(true);
    if (telegram.paired) return ask(del<Phone>("/api/channels/telegram"), "Removed");
    ask(post<Phone>("/api/channels/telegram/pair"));
  };

  return (
    <Link icon="message-circle" label="Telegram" state={state} ok={telegram?.paired ? true : null} action={action} onAction={onAction}>
      {open && (
        <form className="link-form" onSubmit={(e) => { e.preventDefault(); if (token.trim()) ask(post<Phone>("/api/channels/telegram", { token: token.trim() })); }}>
          <input className="well" type="password" autoComplete="off" autoFocus placeholder="Bot token" value={token} onChange={(e) => setToken(e.target.value)} />
          <a className="egg-button" href="https://t.me/BotFather" target="_blank" rel="noreferrer">Get one</a>
          <button type="button" className="egg-button" onClick={() => { setOpen(false); setToken(""); }}>Cancel</button>
          <button type="submit" className="egg-button" data-tone="accent" disabled={!token.trim() || busy}>Connect</button>
        </form>
      )}
      {waiting && telegram?.code && (
        <div className="link-pick">
          <span className="link-code" aria-label="Pairing code">{telegram.code}</span>
          <a className="egg-button" data-tone="accent" href={`https://t.me/${telegram.bot}?start=${telegram.code}`} target="_blank" rel="noreferrer">Open Telegram</a>
        </div>
      )}
      {waiting && (
        <div className="link-busy"><span>Messages pass through Telegram</span>
          <button type="button" className="egg-button" onClick={() => ask(del<Phone>("/api/channels/telegram"), "Removed")}>Remove</button>
        </div>
      )}
      {telegram?.paired && phone && phone.collections.length > 0 && (
        <div className="link-pick" data-wrap>
          <span>It may see, away from this Mac</span>
          <span className="link-chips">{phone.collections.map((c) => <button type="button" key={c.id} className="chip" aria-pressed={phone.reads.includes(c.id)} onClick={() => tick(c.id)}>{c.name}</button>)}</span>
        </div>
      )}
    </Link>
  );
}
