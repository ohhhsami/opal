// A published thing shown inside Egg: the network's own frame page, with the owner's visiting session after the #.
// When the thing asks to sign in, Egg does it, and the frame opens again as the owner.
import { useEffect, useRef, useState } from "react";
import { get } from "../../api.ts";
import { useFrameAppearance } from "./frame-appearance.ts";
import { signIn, usePublishing } from "./store.ts";

/** `room`: a table of the thing's own, for a game shared in the world. */
export function Frame({ id, title, room }: { id: string; title: string; room?: string }) {
  const account = usePublishing((s) => s.shelf?.account?.id ?? null);
  const [url, setUrl] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const sendAppearance = useFrameAppearance(frame, url);
  useEffect(() => {
    let live = true;
    void get<{ url: string }>(`/api/everyone/${id}/visit${room ? `?room=${encodeURIComponent(room)}` : ""}`).then((r) => { if (live) setUrl(r.url); }).catch(() => undefined);
    return () => { live = false; };
  }, [id, room, account]);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => { if (e.source === frame.current?.contentWindow && (e.data as { type?: string } | null)?.type === "egg:sign-in") void signIn(); };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);
  return url ? <iframe ref={frame} key={url} src={url} onLoad={sendAppearance} title={title} allow="fullscreen; clipboard-write" referrerPolicy="no-referrer" /> : null;
}
