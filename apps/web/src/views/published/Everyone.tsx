// The public list: what everyone has published, found by searching. Nothing shows before a search: an unsearched
// list of everything has no order worth reading. A row opens that thing inside Egg.
import { Icon } from "@egg/blocks";
import type { SiteCard, SiteList } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { get } from "../../api.ts";
import { visit } from "./store.ts";

export function Everyone({ active }: { active: boolean }) {
  const [q, setQ] = useState("");
  const [sites, setSites] = useState<SiteCard[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const asked = useRef(0);
  const more = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Coming down to Everyone puts you in the search field: searching is how this list is used.
  useEffect(() => { if (active) field.current?.focus({ preventScroll: true }); }, [active]);

  const load = (query: string, from: string | null) => {
    const mine = ++asked.current;
    setState("loading");
    get<SiteList>(`/api/everyone?q=${encodeURIComponent(query)}${from ? `&cursor=${from}` : ""}`).then((page) => {
      if (mine !== asked.current) return; // a newer search has gone out since
      setSites((was) => (from ? [...was, ...page.sites.filter((s) => !was.some((w) => w.id === s.id))] : page.sites));
      setCursor(page.cursor);
      setState("idle");
    }).catch(() => { if (mine === asked.current) setState("failed"); });
  };

  // Typing searches after a short pause. An empty field asks for nothing and shows nothing.
  useEffect(() => {
    const query = q.trim();
    if (!query) { asked.current += 1; setSites([]); setCursor(null); setState("idle"); return; }
    if (!active) return;
    const wait = setTimeout(() => load(query, null), 220);
    return () => clearTimeout(wait);
  }, [q, active]);

  // More arrive as the end of the list comes into view.
  useEffect(() => {
    const el = more.current;
    if (!el || !cursor || state !== "idle") return;
    const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) load(q.trim(), cursor); });
    seen.observe(el);
    return () => seen.disconnect();
  }, [cursor, state, q]);

  return (
    <section className="pub-stop pub-everyone" data-in={active || undefined} aria-labelledby="everyone-title">
      <h2 className="home-title pub-title" id="everyone-title">Everyone</h2>
      <label className="pub-search egg-surface" data-busy={state === "loading" || undefined} aria-busy={state === "loading"}><Icon name="search" size={16} /><input ref={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search everyone's" spellCheck={false} /></label>
      {q.trim() && <div className="pub-list pub-list-wide egg-surface">
        <ul>
          {sites.map((site) => (
            <li key={site.id} className="pub-row">
              <button type="button" className="pub-row-line pub-other" onClick={() => void visit(site.id, site.title)}>
                <span className="pub-card-name"><span className="pub-card-icon" data-seen="public"><Icon name={site.together ? "users" : site.kind === "document" ? "file-text" : "layout-dashboard"} size={15} filled /></span><span>{site.title}</span></span>
                {site.about && <span className="pub-card-about">{site.about}</span>}
                <span className="pub-card-by"><Icon name="user" size={12} filled />{site.owner}</span>
              </button>
            </li>
          ))}
        </ul>
        {state === "failed" && <button type="button" className="egg-button" onClick={() => load(q.trim(), null)}><Icon name="refresh-cw" size={14} />Again</button>}
        {state === "idle" && !sites.length && <span className="pub-none">Nothing found</span>}
        <div ref={more} className="pub-more" aria-hidden />
      </div>}
    </section>
  );
}
