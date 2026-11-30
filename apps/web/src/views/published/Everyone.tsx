// Everyone is a place (plan/35-world.md): one window onto the world where published things stand and people fly
// between them. The world is the network's own page; the owner's visiting session rides in its address, after the #.
// What the world cannot do itself it asks of Egg: sign in, open a thing as the owner, ask a hatchling for something.
import { useEffect, useRef, useState } from "react";
import { get, post } from "../../api.ts";
import { toast } from "../../state.ts";
import { signIn, usePublishing, visit } from "./store.ts";

type FromWorld = { type?: string; id?: string; title?: string; text?: string; n?: number; method?: string; path?: string; body?: unknown };
type Answer = { ok: boolean; status: number; body: unknown };

export function Everyone({ active }: { active: boolean }) {
  const account = usePublishing((s) => s.shelf?.account?.id ?? null);
  const network = usePublishing((s) => s.shelf?.network ?? null);
  const [url, setUrl] = useState<string | null>(null);
  // The world is not fetched until the owner comes up to it, and then it stays: coming back finds it as it was left.
  const [wanted, setWanted] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => { if (active) setWanted(true); }, [active]);

  useEffect(() => {
    if (!wanted || !network) return;
    let live = true;
    void get<{ url: string }>("/api/world/visit").then((r) => { if (live) setUrl(r.url); }).catch(() => undefined);
    return () => { live = false; };
  }, [wanted, network, account]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = (e.data ?? {}) as FromWorld;
      if (m.type === "egg:sign-in") void signIn();
      else if (m.type === "egg:open" && typeof m.id === "string") void visit(m.id, String(m.title ?? ""));
      else if (m.type === "egg:ask" && typeof m.text === "string" && m.text.trim()) void post("/api/chat", { text: m.text.trim().slice(0, 2000) }).then(() => toast("Asked"), (err: Error) => toast(err.message));
      // The owner's own worlds are made and built as the owner: Egg holds that session, so the call goes through
      // Egg and the answer goes back to the network's page alone.
      else if (m.type === "egg:call" && url && e.origin === new URL(url).origin) {
        const origin = e.origin;
        void post<Answer>("/api/world/call", { method: m.method, path: m.path, body: m.body })
          .catch((err: Error): Answer => ({ ok: false, status: 0, body: { error: err.message } }))
          .then((r) => frame.current?.contentWindow?.postMessage({ type: "egg:result", n: m.n, ok: r.ok, status: r.status, body: r.body }, origin));
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [url]);

  // Arriving puts the keys in the world: flying is how this place is used.
  useEffect(() => { if (active && url) frame.current?.focus({ preventScroll: true }); }, [active, url]);

  return (
    <section className="pub-stop pub-everyone" data-in={active || undefined} aria-label="Everyone">
      <div className="pub-world egg-surface">
        {url && <iframe ref={frame} key={url} src={url} title="Everyone" allow="camera; microphone; display-capture; fullscreen; clipboard-write; autoplay" referrerPolicy="no-referrer" />}
      </div>
    </section>
  );
}
