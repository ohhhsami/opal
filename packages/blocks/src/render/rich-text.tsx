// Rich text inside a block, on Tiptap. The block's `text` prop holds light Markdown; the editor's document is
// parsed from it and written back on blur. No toolbar: the keyboard and Markdown shortcuts are the controls.
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { type CSSProperties, type MouseEvent, useEffect, useRef } from "react";
import type { BlockProps } from "../core/registry.ts";
import { useSurface } from "../core/runtime.ts";
import { VIEW_ROWS } from "../defs/families/collection.ts";
import { parseMarkdown, toMarkdown } from "./rich-markdown.ts";

type Props = { id: string; text: string; className?: string; style?: CSSProperties };

/** An editor for one rich `text` prop of the component `id`. Saves on blur, and only when something changed. */
export function RichText({ id, text, className, style }: Props) {
  const s = useSurface();
  const dirty = useRef(false);
  const editor = useEditor({
    extensions: [StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      // Underline has no Markdown form, so it could not be stored.
      underline: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: "https", protocols: ["http", "https", "mailto"], HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
    })],
    content: parseMarkdown(text),
    editable: s.editable,
    editorProps: { attributes: { class: "egg-rich-body", spellcheck: "false" } },
    onUpdate: () => { dirty.current = true; },
    onBlur: ({ editor: ed }) => {
      if (!dirty.current) return;
      dirty.current = false;
      const next = toMarkdown(ed.getJSON());
      if (next !== text) s.patch(id, { text: next }, "Edit");
    },
  });
  // A change from outside (a hatchling, an undo) replaces the content, unless the user is writing in it.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    const incoming = parseMarkdown(text);
    if (toMarkdown(editor.getJSON()) === toMarkdown(incoming)) return;
    editor.commands.setContent(incoming, { emitUpdate: false });
    dirty.current = false;
  }, [editor, text]);
  useEffect(() => { if (editor && editor.isEditable !== s.editable) editor.setEditable(s.editable, false); }, [editor, s.editable]);
  // While editing, a plain click places the caret. A link opens at rest, or with the platform's modifier key.
  const follow = (e: MouseEvent) => {
    const link = (e.target as HTMLElement).closest("a[href]");
    if (!link) return;
    e.preventDefault();
    if (!s.editable || e.metaKey || e.ctrlKey) window.open(link.getAttribute("href")!, "_blank", "noopener,noreferrer");
  };
  return <EditorContent editor={editor} className={`egg-rich ${className ?? ""}`} style={style} onClick={follow} onKeyDown={(e) => e.stopPropagation()} />;
}

export function Text({ c }: BlockProps<{ text: string }>) {
  return <RichText id={c.id} text={c.text} className="egg-text" />;
}

export function Reading({ c }: BlockProps<{ text: string; size?: "medium" | "large" | "fill" }>) {
  return <RichText id={c.id} text={c.text} className="egg-reading" style={{ height: `calc(var(--egg-row) * ${VIEW_ROWS[c.size ?? "large"]})` }} />;
}
