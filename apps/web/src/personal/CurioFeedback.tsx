import { useEffect, useRef, useState } from "react";
import { Icon } from "@egg/blocks";
import type { PersonalRow } from "@egg/schema";
import { post } from "../api.ts";
import { invalidate, queryString, usePersonal } from "./store.ts";
export function FeedbackDialog({ row, rating, close }: { row: PersonalRow; rating?: "like" | "dislike"; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    s = usePersonal();
  const [choice, choose] = useState(rating),
    [remark, write] = useState(rating && rating !== row.feedback?.rating ? "" : (row.feedback?.remark ?? "")),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const save = async (value: "like" | "dislike" | "note" | "clear") => {
    setBusy(true);
    setError("");
    try {
      await post("/api/personal/action" + queryString(), {
        op: "rate",
        key: row.key,
        revision: row.revision,
        workspace: s.workspace,
        rating: value,
        remark,
        feedbackRevision: row.feedback?.revision ?? "",
      });
      invalidate();
      close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <dialog className="curio-dialog egg-surface" aria-labelledby="curio-feedback-title" ref={dialog} onCancel={close}>
      <header>
        <h2 id="curio-feedback-title">{row.title}</h2>
        <button className="egg-icon-button" aria-label="Close feedback" onClick={close}>
          <Icon name="x" size={16} />
        </button>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(choice ?? "note");
        }}
      >
        <div role="group" aria-label="Your rating" className="egg-segmented pw-switch">
          {(["like", "dislike"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={choice === v} onClick={() => choose(choice === v ? undefined : v)}>
              {v === "like" ? "Like" : "Dislike"}
            </button>
          ))}
        </div>
        <label>
          {choice === "like" ? "What do you like about it?" : choice === "dislike" ? "What do you dislike about it?" : "Your note"}
          <textarea className="egg-input" rows={4} maxLength={2000} value={remark} onChange={(e) => write(e.target.value)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          {row.feedback && (
            <button type="button" className="egg-bare" disabled={busy || s.offline} onClick={() => void save("clear")}>
              Clear feedback
            </button>
          )}
          <button className="egg-button" disabled={(!choice && !remark.trim()) || busy || s.offline}>
            Save feedback
          </button>
        </footer>
      </form>
    </dialog>
  );
}
