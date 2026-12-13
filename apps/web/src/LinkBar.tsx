// Opal seen through a private link: the time left and Done, which destroys the link. On this Mac itself there is no
// link and this shows nothing. Design: plan/52-private-links.md.
import type { LinkState } from "@egg/schema";
import { useEffect, useState } from "react";
import "./link-bar.css";

export const throughPrivateLink = typeof location !== "undefined" && !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
/** The link's own page says it has ended. */
const leave = () => location.replace("/l/");

export function LinkBar() {
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!throughPrivateLink) return;
    let over = false;
    const ask = () => fetch("/l/state", { cache: "no-store" }).then(async (res) => {
      if (over) return;
      if (!res.ok) return leave();
      setUntil(Date.parse(((await res.json()) as LinkState).until));
    }).catch(() => undefined);
    void ask();
    const asking = setInterval(() => void ask(), 15_000);
    const ticking = setInterval(() => setNow(Date.now()), 500);
    return () => { over = true; clearInterval(asking); clearInterval(ticking); };
  }, []);
  useEffect(() => { if (until !== null && until <= now) leave(); }, [until, now]);
  if (!throughPrivateLink || until === null) return null;
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  const done = () => {
    setBusy(true);
    void fetch("/l/done", { method: "POST" }).then((res) => (res.ok || res.status === 404 ? leave() : setBusy(false))).catch(() => setBusy(false));
  };
  return <div className="link-bar" role="status">
    <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
    <button type="button" disabled={busy} onClick={done}>Done</button>
  </div>;
}
