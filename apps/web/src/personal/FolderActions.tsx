import { Icon } from "@egg/blocks";
import type { CatalogItem, Folder } from "@egg/schema";
import { useEffect, useRef, useState } from "react";

export type FolderAction = { kind: "new" } | { kind: "text" } | { kind: "edit" } | { kind: "organize"; item: CatalogItem };
type Props = {
  action: FolderAction;
  folder: string;
  title: string;
  writablePlacement: boolean;
  folders: Folder[];
  path: (folder: string) => string;
  close: () => void;
  change: (op: string, values?: Record<string, unknown>) => Promise<void>;
  createFile: (file: File) => Promise<void>;
  parent: () => void;
};

export function FolderActions({ action, folder, title, writablePlacement, folders, path, close, change, createFile, parent }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, rename] = useState(action.kind === "edit" ? title : "");
  const [body, write] = useState(""),
    [to, choose] = useState(""),
    [filter, search] = useState("");
  const [busy, working] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const run = async (fn: () => Promise<void>) => {
    working(true);
    fail("");
    try {
      await fn();
      close();
    } catch (e) {
      fail((e as Error).message);
      working(false);
    }
  };
  const creating = action.kind === "new" || action.kind === "text";
  const heading =
    action.kind === "new"
      ? "New folder"
      : action.kind === "text"
        ? "New text file"
        : action.kind === "edit"
          ? "Edit folder"
          : action.item.title;
  const destinations = ["", ...folders.map((f) => f.id)].filter((id) => {
    if (action.kind === "edit") {
      for (let at = id; at; at = folders.find((f) => f.id === at)?.parent ?? "") if (at === folder) return false;
    }
    return path(id).toLowerCase().includes(filter.toLowerCase());
  });
  return (
    <dialog ref={dialog} className="fb-dialog egg-surface" aria-labelledby="fb-action-title" onCancel={close}>
      <header>
        <h2 id="fb-action-title">{heading}</h2>
        <button className="egg-icon-button" aria-label="Close" onClick={close}>
          <Icon name="x" size={16} />
        </button>
      </header>
      {action.kind !== "organize" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() =>
              action.kind === "text"
                ? createFile(new File([body], name.trim(), { type: "text/plain" }))
                : change(action.kind === "new" ? "create" : "rename", { name: name.trim() }),
            );
          }}
        >
          <label>
            {action.kind === "text" ? "File name" : "Folder name"}
            <input
              autoFocus
              className="egg-input"
              maxLength={action.kind === "text" ? 200 : 80}
              placeholder={action.kind === "text" ? "Notes.txt" : undefined}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          {action.kind === "text" && (
            <label>
              Contents
              <textarea className="egg-input" rows={5} value={body} onChange={(e) => write(e.target.value)} />
            </label>
          )}
          <footer>
            <button className="egg-button" disabled={busy || !name.trim()}>
              {creating ? "Create" : "Save name"}
            </button>
          </footer>
        </form>
      )}
      {!creating && (
        <>
          <label>
            {action.kind === "edit" ? "Move folder to" : "Destination folder"}
            <input
              type="search"
              className="egg-input"
              placeholder="Find a folder"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="fb-destinations" role="group" aria-label="Folders">
            {destinations.map((id) => (
              <button key={id} type="button" className="egg-bare" aria-pressed={to === id} onClick={() => choose(id)}>
                <Icon name="folder" size={16} />
                <span>{path(id)}</span>
                {id === to && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
          <footer>
            {action.kind === "edit" ? (
              <>
                <button
                  className="egg-bare"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await change("remove");
                      parent();
                    })
                  }
                >
                  Remove folder
                </button>
                <button className="egg-button" disabled={busy} onClick={() => void run(() => change("reparent", { to }))}>
                  Move folder
                </button>
              </>
            ) : (
              action.kind === "organize" && (
                <>
                  {writablePlacement && (
                    <button className="egg-bare" disabled={busy} onClick={() => void run(() => change("unlink", { item: action.item }))}>
                      Remove placement
                    </button>
                  )}
                  {writablePlacement && (
                    <button
                      className="egg-button"
                      disabled={busy || to === folder}
                      onClick={() => void run(() => change("move", { item: action.item, to }))}
                    >
                      Move
                    </button>
                  )}
                  <button className="egg-button" disabled={busy} onClick={() => void run(() => change("add", { item: action.item, to }))}>
                    Add to folder
                  </button>
                </>
              )
            )}
          </footer>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
