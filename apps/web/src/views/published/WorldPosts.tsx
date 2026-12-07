// A helper that writes in the world (plan/49-world-posts.md). The first time in the world the owner is offered it;
// after that one small button at the foot of the world opens the same choices: who writes, what it leaves out, what
// went up. Nothing here takes words to post: every post is the helper's own, and waits for a yes as a card.
import { Icon, PressNote, usePressing } from "@egg/blocks";
import { WORLD_POSTS } from "@egg/schema/world-posts";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Face } from "../../stage/Face.tsx";
import { nameOf } from "../../stage/floor.ts";
import { toast, useStore } from "../../state.ts";
import { Sheet } from "../overlays.tsx";
import { leaveOut, readWorldPosts, removeWorldPost, setWorldPosts, useWorldPosts } from "./world-posts.ts";

const said = (e: Error): void => toast(e.message);
const day = (at: string): string => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Helpers({ ids, chosen, onPick }: { ids: string[]; chosen: string | null; onPick: (id: string) => void }) {
  const definition = useStore((s) => s.definition);
  return (
    <div className="wp-helpers" role="group" aria-label="Helper">
      {ids.map((id) => (
        <button type="button" key={id} className="wp-helper" aria-pressed={id === chosen} onClick={() => onPick(id)}>
          <Face id={id} size={34} /><span>{nameOf(definition, id)}</span>
        </button>
      ))}
    </div>
  );
}

function Choices({ onClose }: { onClose: () => void }) {
  const view = useWorldPosts()!;
  const k = usePressing();
  const [entry, setEntry] = useState("");
  const add = () => {
    const words = entry.trim().replace(/\s+/g, " ").slice(0, WORLD_POSTS.withoutEntry);
    if (!words) return;
    setEntry("");
    void leaveOut((have) => (have.some((x) => x.toLowerCase() === words.toLowerCase()) ? have : [...have, words])).catch(said);
  };
  const { posts, replies } = view.posted;
  const up = [...posts.map((p) => ({ id: p.id, at: p.at, title: p.title, what: p.form })), ...replies.map((r) => ({ id: r.id, at: r.at, title: r.title, what: "reply" }))].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Sheet title="World posts" onClose={onClose}>
      <div className="wp-sheet">
        <section>
          <h3 className="wp-label">Helper</h3>
          <Helpers ids={view.helpers} chosen={view.helper} onPick={(helper) => void setWorldPosts({ helper }).catch(said)} />
          {view.helper && <button type="button" className="egg-button wp-off" onClick={() => void setWorldPosts({ helper: null }).catch(said)}>Turn off</button>}
        </section>
        <section>
          <h3 className="wp-label">Leave out</h3>
          <div className="wp-without">
            {view.without.map((w) => (
              <span key={w} className="chip" data-static>{w}<button type="button" className="egg-bare" aria-label={`Remove ${w}`} onClick={() => void leaveOut((have) => have.filter((x) => x !== w)).catch(said)}><Icon name="x" size={12} /></button></span>
            ))}
            <input className="well" aria-label="Leave out" placeholder="A subject or a word" maxLength={WORLD_POSTS.withoutEntry} value={entry} onChange={(e) => setEntry(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} onBlur={add} />
          </div>
        </section>
        {up.length > 0 && (
          <section>
            <h3 className="wp-label">Posted</h3>
            <ul className="wp-posted">
              {up.map((p) => (
                <li key={p.id}>
                  <span className="wp-posted-title">{p.title}</span>
                  <span className="wp-posted-what">{p.what} · {day(p.at)}</span>
                  <button type="button" className="egg-icon-button" aria-label={`Take down ${p.title}`} {...k.button(p.id)} onClick={() => k.press(p.id, () => removeWorldPost(p.id))}><Icon name="trash-2" size={14} /></button>
                </li>
              ))}
            </ul>
            <PressNote p={k} />
          </section>
        )}
      </div>
    </Sheet>
  );
}

/** Whether the world has the button go off the screen now, and whether because the person moves. */
export type PostsAway = { away: boolean; moving: boolean };
/** Under the pointer, and for this long after it leaves, the button stays whatever the world says. */
const STAY_MS = 3000;

/**
 * The button goes off the screen with the world's own controls (plan/35-world.md, Out of the way). The pointer is in
 * the world's page, so the world says when, once told where the button lies (`place`).
 */
function PostsButton({ helper, away, place, onOpen }: { helper: string | null; away: PostsAway; place: (el: HTMLElement | null) => void; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const timer = useRef(0);
  const [stay, setStay] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    place(el);
    const seen = new ResizeObserver(() => place(el));
    seen.observe(el);
    if (el.offsetParent) seen.observe(el.offsetParent);
    return () => { seen.disconnect(); place(null); };
  }, [place]);
  // Moving lets go at once, unless the pointer is on it.
  useEffect(() => {
    if (!away.away || !away.moving || ref.current?.matches(":hover")) return;
    clearTimeout(timer.current);
    setStay(false);
  }, [away]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button" ref={ref} className="wp-foot egg-surface" data-on={helper ? "" : undefined} data-away={away.away && !stay ? "" : undefined} onClick={onOpen}
      onPointerEnter={() => { clearTimeout(timer.current); setStay(true); }}
      onPointerLeave={() => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setStay(false), STAY_MS); }}
    >
      {helper ? <Face id={helper} size={20} /> : <Icon name="pen" size={14} />}Posts
    </button>
  );
}

/** Over the world window: the offer when it is due, else the button. */
export function WorldPosts({ away, place }: { away: PostsAway; place: (el: HTMLElement | null) => void }) {
  const view = useWorldPosts();
  const [open, setOpen] = useState(false);
  useEffect(() => { void readWorldPosts(); }, []);
  if (!view || !view.helpers.length) return null;
  // The sheet is the app's own, over everything: not inside the world's window.
  if (open) return createPortal(<Choices onClose={() => setOpen(false)} />, document.body);
  if (view.offer) {
    return (
      <div className="wp-offer egg-surface" role="dialog" aria-label="A helper posts here">
        <span className="wp-offer-title">A helper posts here daily</span>
        <span className="wp-offer-note">Its own writing. You approve each one.</span>
        <Helpers ids={view.helpers} chosen={null} onPick={(helper) => void setWorldPosts({ helper }).then(() => toast("It is reading the world")).catch(said)} />
        <button type="button" className="egg-button" onClick={() => void setWorldPosts({ dismiss: true }).catch(said)}>Not now</button>
      </div>
    );
  }
  return <PostsButton helper={view.helper} away={away} place={place} onOpen={() => setOpen(true)} />;
}
