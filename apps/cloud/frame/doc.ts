// A document people write in together: one caret each, read-only for a viewer.
import { Editor } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import StarterKit from "@tiptap/starter-kit";
import type { Room } from "./room.ts";

export function openDocument(element: HTMLElement, room: Room, user: { name: string; color: string }, editable: boolean): Editor {
  return new Editor({
    element, editable,
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      Collaboration.configure({ document: room.doc }),
      CollaborationCaret.configure({ provider: { awareness: room.awareness }, user }),
    ],
  });
}

/** The published text, written once into a document nobody has written in yet. */
export async function seedDocument(editor: Editor, room: Room, address: string): Promise<void> {
  const html = await fetch(address).then((r) => (r.ok ? r.text() : ""));
  const body = new DOMParser().parseFromString(html, "text/html").querySelector("article") ?? new DOMParser().parseFromString(html, "text/html").body;
  body.querySelectorAll("script, style").forEach((el) => el.remove());
  const was = editor.isEditable;
  room.seed(() => {
    editor.setEditable(true, false);
    editor.commands.setContent(body.innerHTML || "<p></p>");
    editor.setEditable(was, false);
  });
}
