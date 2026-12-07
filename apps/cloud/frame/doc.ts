// A document people write in together: one caret each, read-only for a viewer. Only someone who may write
// writes the published text into it the first time; a reader who comes before them sees that text unshared.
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

/** The published text, as the editor takes it. */
async function publishedText(address: string): Promise<string> {
  const html = await fetch(address).then((r) => (r.ok ? r.text() : ""));
  const page = new DOMParser().parseFromString(html, "text/html");
  const body = page.querySelector("article") ?? page.body;
  body.querySelectorAll("script, style").forEach((el) => el.remove());
  return body.innerHTML || "<p></p>";
}

/** The published text, written once into a document nobody has written in yet, by someone who may write. */
export async function seedDocument(editor: Editor, room: Room, address: string): Promise<void> {
  const text = await publishedText(address);
  const was = editor.isEditable;
  room.seed(() => {
    editor.setEditable(true, false);
    editor.commands.setContent(text);
    editor.setEditable(was, false);
  });
}

/** For a reader, before anyone who may write has opened it: the published text, read-only and not shared. */
export async function showPublished(element: HTMLElement, address: string): Promise<{ close(): void }> {
  const holder = element.appendChild(document.createElement("div"));
  const editor = new Editor({ element: holder, editable: false, extensions: [StarterKit], content: await publishedText(address) });
  return { close: () => { editor.destroy(); holder.remove(); } };
}
