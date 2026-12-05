import { Icon } from "@egg/blocks";
import { useState, useRef, useLayoutEffect, useEffect, useSyncExternalStore } from "react";
import { get, post } from "../api.ts";
import { go, toast } from "../state.ts";
import { Sheet } from "../views/overlays.tsx";
import { backOriginal, usePersonal } from "./store.ts";
const mq = () => window.matchMedia("(min-width:1050px)");
const subscribe = (f: () => void) => {
  const m = mq();
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
};
export function useReadingPane() {
  return useSyncExternalStore(
    subscribe,
    () => mq().matches,
    () => false,
  );
}
type Message = { id: string; at: string; text: string; sender: string; seen: number; direction: string };
export function Thread({ id, inline = false }: { id: string; inline?: boolean }) {
  const [lines, setLines] = useState<Message[]>([]),
    [draft, write] = useState(""),
    [sending, setSending] = useState(false);
  const [limit, setLimit] = useState(40),
    [earlier, setEarlier] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    last = useRef(""),
    oldHeight = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!box.current || !lines.length) return;
    if (oldHeight.current !== null) {
      box.current.scrollTop += box.current.scrollHeight - oldHeight.current;
      oldHeight.current = null;
    } else if (last.current !== id) box.current.scrollTop = box.current.scrollHeight;
    last.current = id;
  }, [id, lines]);
  const { version, offline } = usePersonal();
  useEffect(() => {
    let active = true;
    get<{ messages: Message[]; earlier: boolean }>("/api/personal/thread?id=" + encodeURIComponent(id) + "&limit=" + limit)
      .then(({ messages: rows, earlier }) => {
        if (!active) return;
        setEarlier(earlier);
        setLines(rows);
        const unread = rows.filter((r) => !r.seen);
        if (unread.length) void post("/api/personal/seen", { id, messages: unread.map((m) => m.id) }).catch((e: Error) => toast(e.message));
      })
      .catch((e: Error) => {
        if (active) {
          setLines([]);
          toast(e.message);
        }
      });
    return () => {
      active = false;
    };
  }, [id, version, limit]);
  const send = async () => {
    setSending(true);
    try {
      const r = await post<{ status: string }>("/api/personal/reply", { id, text: draft });
      toast(r.status === "waiting" ? "Awaiting approval" : r.status);
      write("");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const close = () => {
    if (!backOriginal()) go({ personalSource: undefined });
  };
  const contents = (
    <>
      <div className="pw-thread" ref={box}>
        {earlier && (
          <button
            className="egg-button"
            onClick={() => {
              oldHeight.current = box.current?.scrollHeight ?? null;
              setLimit((n) => n + 40);
            }}
          >
            Earlier messages
          </button>
        )}
        {lines.map((m) => (
          <div key={m.id} data-direction={m.direction}>
            <small>
              {m.direction === "out" ? "You · " : ""}
              {new Date(m.at).toLocaleString()}
            </small>
            <p>{m.text}</p>
          </div>
        ))}
      </div>
      <form
        className="pw-controls"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input className="egg-input" aria-label="Reply" placeholder="Reply" value={draft} onChange={(e) => write(e.target.value)} />
        <button className="egg-button" disabled={!draft.trim() || offline || sending}>
          Send
        </button>
      </form>
    </>
  );
  const title = lines[0]?.sender ?? "Conversation";
  return inline ? (
    <section className="pw-reading">
      <header>
        <h2>{title}</h2>
        <button onClick={close} className="egg-icon-button" aria-label="Close">
          <Icon name="x" size={15} />
        </button>
      </header>
      {contents}
    </section>
  ) : (
    <Sheet title={title} onClose={close}>
      {contents}
    </Sheet>
  );
}
