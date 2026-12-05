import { Icon } from "@egg/blocks";
import { curioCovers, type PersonalRow } from "@egg/schema";
import { useState } from "react";
import { post } from "../api.ts";
import { toast } from "../state.ts";
import { act, invalidate, linkedView, openOriginal, usePersonal } from "./store.ts";
import { FeedbackDialog } from "./CurioFeedback.tsx";
import { fitCurioCard } from "./curio-layout.ts";
import "./curios.css";

const categories = { all: "For you", art: "Art", story: "Stories", product: "Shop", saved: "Saved", rated: "Rated" } as const;
function price(row: PersonalRow) {
  const c = row.curio!;
  if (c.price === undefined || !c.currency) return "";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: c.currency,
      currencyDisplay: "code",
      maximumFractionDigits: 2,
    }).format(c.price);
  } catch {
    return "";
  }
}
export function Curios() {
  const data = usePersonal(),
    topics = data.interests ?? [],
    saved = new Set(data.savedCurios);
  const [filter, select] = useState<keyof typeof categories>(
      () =>
        (Object.keys(categories) as (keyof typeof categories)[]).find((k) => categories[k].toLowerCase() === linkedView("curios")) ?? "all",
    ),
    [editing, edit] = useState<boolean | null>(null),
    [topic, type] = useState(""),
    [busy, pending] = useState(false),
    [limit, more] = useState(12);
  const follow = async (name: string, on = true) => {
    if (!name.trim() || busy) return;
    pending(true);
    try {
      await post("/api/personal/interests", { topic: name.trim(), on });
      type("");
      invalidate();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      pending(false);
    }
  };
  const [editor, editFeedback] = useState<{ row: PersonalRow; rating?: "like" | "dislike" }>();
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const eligible = data.rows.filter((r) => r.kind === "curios" && r.curio && !failed.has(r.curio.image));
  const unique = [...new Map(eligible.map((r) => [r.curio!.url, r])).values()];
  // Interleave the available kinds so a large shop catalog leaves room for art and news.
  const groups = (["art", "product", "story"] as const).map((kind) => unique.filter((r) => r.curio!.kind === kind));
  const mixed: PersonalRow[] = [];
  for (let i = 0; i < Math.max(...groups.map((g) => g.length)); i++) for (const g of groups) if (g[i]) mixed.push(g[i]);
  const likedTopics = new Set(unique.filter((r) => r.feedback?.rating === "like").map((r) => r.context));
  const forYou = mixed
    .filter((r) => r.feedback?.rating !== "dislike")
    .sort((a, b) => Number(likedTopics.has(b.context)) - Number(likedTopics.has(a.context)));
  const rows = (filter === "all" ? forYou : unique).filter(
    (r) =>
      filter === "all" || (filter === "rated" ? !!r.feedback : filter === "saved" ? saved.has(r.curio!.url) : r.curio!.kind === filter),
  );
  const manage = editing ?? (!topics.length && !["saved", "rated"].includes(filter));
  const empty = {
    all: "No matching finds yet",
    art: "No artwork for these interests yet",
    story: "No illustrated stories for these interests yet",
    product: "No products for these interests yet",
    rated: "Your likes, dislikes and notes appear here",
    saved: "Save a find with the bookmark on its card",
  }[filter];
  return (
    <section className="curios">
      <header className="curio-nav">
        <nav aria-label="Curios sections" className="egg-segmented pw-switch">
          {Object.entries(categories).map(([k, v]) => (
            <button
              type="button"
              className="egg-bare"
              key={k}
              aria-pressed={k === filter}
              onClick={() => {
                select(k as keyof typeof categories);
                more(12);
              }}
            >
              {v}
            </button>
          ))}
        </nav>
        <button type="button" className="egg-button" aria-expanded={manage} onClick={() => edit(!manage)}>
          <Icon name="sliders-horizontal" size={14} />
          Following{topics.length ? " · " + topics.length : ""}
        </button>
      </header>
      {manage && (
        <div className="curio-follow">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void follow(topic);
            }}
          >
            <input
              className="egg-input"
              aria-label="Person or topic"
              placeholder="Person or topic"
              maxLength={80}
              value={topic}
              onChange={(e) => type(e.target.value)}
            />
            <button className="egg-button" disabled={busy || !topic.trim() || data.offline}>
              Follow
            </button>
          </form>
          {topics.length > 0 && (
            <div className="curio-tags">
              {topics.map((t) => (
                <button
                  type="button"
                  className="egg-button"
                  key={t}
                  aria-label={"Unfollow " + t}
                  disabled={busy || data.offline}
                  onClick={() => void follow(t, false)}
                >
                  {t}
                  <Icon name="x" size={12} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {!topics.length && (filter === "all" || filter === "art") && (
        <section className="curio-cover-shelf" aria-label="Interests to follow">
          {curioCovers.map((c) => (
            <button
              type="button"
              key={c.id}
              disabled={busy || data.offline}
              aria-label={"Follow " + c.topic}
              onClick={() => void follow(c.topic)}
            >
              <img src={"/curios/" + c.id + ".webp"} alt={c.title} />
              <span>
                {c.topic}
                <Icon name="plus" size={16} />
              </span>
            </button>
          ))}
        </section>
      )}
      {rows.length > 0 ? (
        <div className="curio-grid">
          {rows.slice(0, limit).map((r, i) => {
            const c = r.curio!,
              amount = price(r);
            return (
              <article ref={fitCurioCard} className="curio-tile" key={r.key} data-kind={c.kind}>
                <a href={c.url} target="_blank" rel="noopener noreferrer" aria-label={"Open " + r.title} className="curio-image">
                  <img
                    src={c.image}
                    alt={r.title}
                    width={c.width}
                    height={c.height}
                    loading={i < 3 ? "eager" : "lazy"}
                    referrerPolicy="no-referrer"
                    onError={() => setFailed((previous) => new Set([...previous, c.image]))}
                  />
                </a>
                <div className="curio-caption">
                  <small>{c.publisher}</small>
                  <a href={c.url} target="_blank" rel="noopener noreferrer">
                    {r.title}
                  </a>
                  <div className="curio-foot">
                    <span>
                      {amount || (c.at ? new Date(c.at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : r.context)}
                    </span>
                    {r.source.kind === "record" && (
                      <button
                        className="egg-icon-button"
                        aria-label={"Original record for " + r.title}
                        onClick={() => openOriginal(r.source)}
                      >
                        <Icon name="file-text" size={14} />
                      </button>
                    )}
                    <button
                      className="egg-icon-button"
                      aria-pressed={saved.has(r.curio!.url)}
                      aria-label={(saved.has(r.curio!.url) ? "Unsave " : "Save ") + r.title}
                      disabled={data.offline}
                      onClick={() => void act(r, saved.has(r.curio!.url) ? "unsave" : "save")}
                    >
                      <Icon name="bookmark" size={15} filled={saved.has(r.curio!.url)} />
                    </button>
                  </div>
                  <div className="curio-reactions" role="group" aria-label={"Feedback on " + r.title}>
                    {(["like", "dislike"] as const).map((v) => (
                      <button
                        key={v}
                        className="egg-bare"
                        aria-label={(v === "like" ? "Like " : "Dislike ") + r.title}
                        aria-pressed={r.feedback?.rating === v}
                        disabled={data.offline}
                        onClick={() => editFeedback({ row: r, rating: v })}
                      >
                        {v === "like" ? "Like" : "Dislike"}
                      </button>
                    ))}
                    <button
                      className="egg-bare"
                      aria-label={"Edit note for " + r.title}
                      disabled={data.offline}
                      onClick={() => editFeedback({ row: r, rating: r.feedback?.rating === "note" ? undefined : r.feedback?.rating })}
                    >
                      Note
                    </button>
                  </div>
                  {r.feedback?.remark && <p className="curio-note">{r.feedback.remark}</p>}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        (!!topics.length || !["all", "art"].includes(filter)) && (
          <p className="pw-empty">{filter !== "saved" && data.findingCurios ? "Finding pictures…" : empty}</p>
        )
      )}
      {editor && <FeedbackDialog row={editor.row} rating={editor.rating} close={() => editFeedback(undefined)} />}
      {rows.length > limit && (
        <button className="egg-button" onClick={() => more(limit + 12)}>
          Show more
        </button>
      )}
    </section>
  );
}
