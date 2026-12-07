// Everyone is a place (plan/35-world.md): one window onto the world where published things stand and people fly
// between them. The world is the network's own page; the owner's visiting session rides in its address, after the #.
// What the world cannot do itself it asks of Egg: sign in, open a thing as the owner, ask for something to be made.
import { useCallback, useEffect, useRef, useState } from "react";
import { get, post } from "../../api.ts";
import type { GameBuild } from "@egg/schema/world";
import { Icon } from "@egg/blocks";
import { LEGACY_SITE_MANIFEST_FILE, SITE_MANIFEST_FILE } from "@egg/schema";
import { go, toast } from "../../state.ts";
import { signIn, usePublishing, visit } from "./store.ts";
import { useFrameAppearance } from "./frame-appearance.ts";
import { useTuck } from "./tuck.ts";
import { followWorld } from "./world-progress.ts";
import { follow, type ThreadTell } from "./world-thread.ts";
import { WorldPosts, type PostsAway } from "./WorldPosts.tsx";

type FromWorld = { world?: string; type?: string; id?: string; title?: string; room?: string; text?: string; context?: string; thread?: string; requestId?: string; gameBuild?: boolean; n?: number; method?: string; path?: string; body?: unknown; ref?: string; name?: string; turns?: unknown; private?: boolean; away?: boolean; moving?: boolean };
type Answer = { ok: boolean; status: number; body: unknown };

export function Everyone({ active }: { active: boolean }) {
  const account = usePublishing((s) => s.shelf?.account?.id ?? null);
  const network = usePublishing((s) => s.shelf?.network);
  const [url, setUrl] = useState<string | null>(null);
  // The world is not fetched until the owner comes up to it, and then it stays: coming back finds it as it was left.
  const [wanted, setWanted] = useState(false);
  // The window shows a private world: no posts are written there, so their control stays out (plan/49-world-posts.md).
  const [closedWorld, setClosedWorld] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const joinAfterSignIn = useRef<string | null>(null);
  const sendAppearance = useFrameAppearance(frame, url);
  // The thread of the world's asking that is being followed: a game being made there (world-thread.ts).
  const following = useRef<{ thread: string; asked(): void; stop(): void } | null>(null);
  // The Posts button goes off the screen with the world's own controls: the world is told where it lies and says when.
  const [postsAway, setPostsAway] = useState<PostsAway>({ away: false, moving: false });
  const posts = useRef<HTMLElement | null>(null);
  const sendPosts = useCallback(() => {
    const f = frame.current, el = posts.current;
    if (!f?.contentWindow || !url) return;
    const at = el && { x: el.offsetLeft - f.offsetLeft, y: el.offsetTop - f.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
    f.contentWindow.postMessage({ type: "egg:posts-at", at }, new URL(url).origin);
  }, [url]);
  const placePosts = useCallback((el: HTMLElement | null) => { posts.current = el; sendPosts(); }, [sendPosts]);
  useEffect(() => setPostsAway({ away: false, moving: false }), [url]);
  useEffect(() => { if (active) setWanted(true); }, [active]);
  useEffect(() => () => following.current?.stop(), []);
  const tuck = useTuck(active);

  useEffect(() => {
    if (!wanted || !network) return;
    let live = true;
    void get<{ url: string }>("/api/world/visit").then((r) => {
      if (!live) return;
      const address = new URL(r.url);
      if (account && joinAfterSignIn.current) {
        address.pathname = "/w/" + joinAfterSignIn.current;
        joinAfterSignIn.current = null;
      }
      address.searchParams.set("appearance", document.documentElement.dataset.eggMode ?? "light");
      setUrl(address.href);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [wanted, network, account]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = (e.data ?? {}) as FromWorld;
      if (m.type === "egg:watch-world" && url && e.origin === new URL(url).origin && typeof m.thread === "string" && /^w-[a-z2-7]{16}$/.test(m.thread)) {
        following.current?.stop();
        const target = frame.current?.contentWindow;
        following.current = { thread: m.thread, ...followWorld(m.thread, msg => target?.postMessage(msg, e.origin)) };
      } else if (m.type === "egg:sign-in") {
        joinAfterSignIn.current = url && e.origin === new URL(url).origin && typeof m.world === "string" && /^[a-z2-7]{16}$/.test(m.world) ? m.world : null;
        void signIn();
      }
      else if (m.type === "egg:world-visibility" && url && e.origin === new URL(url).origin) setClosedWorld(m.private === true);
      else if (m.type === "egg:world-ready") sendPosts();
      else if (m.type === "egg:posts-away" && url && e.origin === new URL(url).origin) setPostsAway({ away: m.away === true, moving: m.moving === true });
      else if (m.type === "egg:open" && typeof m.id === "string") void visit(m.id, String(m.title ?? ""), typeof m.room === "string" ? m.room : undefined);
      else if (m.type === "egg:game-builds" && url && e.origin === new URL(url).origin) {
        const target = frame.current?.contentWindow;
        const talk = typeof m.thread === "string" && /^g[A-Za-z0-9_-]{3,39}$/.test(m.thread) ? `?talk=m.${m.thread}` : "";
        const reply = (data: { builds: GameBuild[] } | { error: string }) =>
          target?.postMessage({ type: "egg:game-builds-result", n: m.n, ...data }, e.origin);
        void get<{ builds: GameBuild[] }>(`/api/game-builds${talk}`).then(reply, () => reply({ error: "Couldn’t load game builds" }));
      }
      // Words to someone simulated in the world (plan/51-personality.md): answered by the owner's own model.
      else if (m.type === "egg:npc-say" && url && e.origin === new URL(url).origin && typeof m.n === "number") {
        const target = frame.current?.contentWindow;
        const origin = e.origin;
        void post<{ text: string }>("/api/world/npc", { ref: m.ref, name: m.name, text: m.text, turns: m.turns }).then(
          (r) => target?.postMessage({ type: "egg:npc-said", n: m.n, text: r.text }, origin),
          (err: Error) => target?.postMessage({ type: "egg:npc-said", n: m.n, error: err.message }, origin),
        );
      }
      else if (m.type === "egg:ask" && typeof m.text === "string" && m.text.trim()) {
        // Something to make, in a conversation of its own (plan/17-conversation.md, Made apart): never the hatchling's
        // thread, never handed to a helper. Asked with a thread, the world is told how it goes: only the network's own
        // page, and only this window's. The same thread again says more about the same thing.
        const origin = e.origin;
        const thread = typeof m.thread === "string" && /^[A-Za-z0-9_-]{4,40}$/.test(m.thread) && url && origin === new URL(url).origin ? m.thread : null;
        const worldAsk = !!thread && /^w-[a-z2-7]{16}$/.test(thread);
        const say = (told: ThreadTell): void => frame.current?.contentWindow?.postMessage(told, origin);
        if (thread && !m.gameBuild && following.current?.thread !== thread) {
          following.current?.stop();
          following.current = { thread, ...(worldAsk ? followWorld : follow)(thread, say) };
        }
        if (worldAsk && following.current?.thread === thread) following.current!.asked();
        // Older hosted worlds still send the former filename in their instructions to the builder.
        const context = typeof m.context === "string"
          ? m.context.trim().slice(0, 4000).replaceAll(LEGACY_SITE_MANIFEST_FILE, SITE_MANIFEST_FILE) || undefined
          : undefined;
        void post("/api/makes", { job: thread ?? undefined, text: m.text.trim().slice(0, 2000), context }).then(
          () => {
            if (!worldAsk) toast("Asked");
            if (thread && m.gameBuild) say({ type: "egg:thread", thread, state: "asked" });
            else if (!worldAsk && following.current?.thread === thread) following.current?.asked();
          },
          (err: Error) => {
            if (!worldAsk || !m.requestId) toast(err.message);
            if (thread) say({ type: "egg:thread", thread, state: "failed", requestId: m.requestId, error: err.message });
          },
        );
      }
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
  }, [url, sendPosts]);

  // Arriving puts the keys in the world: flying is how this place is used. The frame is focused again once its page
  // has loaded, since focus given to a frame still loading does not pass to the page that arrives in it.
  const activeNow = useRef(active);
  activeNow.current = active;
  const keysIn = useCallback(() => {
    frame.current?.focus({ preventScroll: true });
    frame.current?.contentWindow?.focus();
  }, []);
  useEffect(() => { if (active && url) keysIn(); }, [active, url, keysIn]);
  const loaded = useCallback(() => { sendAppearance(); if (activeNow.current) keysIn(); }, [sendAppearance, keysIn]);
  return (
    <section className="pub-stop pub-everyone" data-in={active || undefined} data-tucked={tuck.tucked || undefined} aria-label="Everyone">
      {tuck.tucked && <div className="pub-edge" aria-hidden onPointerEnter={tuck.show} />}
      <div className="pub-world egg-surface" ref={tuck.surface}>
        {url && network && <iframe ref={frame} key={url} src={url} onLoad={loaded} title="Everyone" inert={!active} allow="camera; microphone; display-capture; fullscreen; clipboard-write; autoplay" referrerPolicy="no-referrer" />}
        {active && account && url && network && !closedWorld && <WorldPosts away={postsAway} place={placePosts} />}
        {network === null && <button type="button" className="egg-button pub-world-setup" inert={!active} onClick={() => go({ overlay: "settings" })}><Icon name="cloud" size={15} />Cloud</button>}
      </div>
    </section>
  );
}
