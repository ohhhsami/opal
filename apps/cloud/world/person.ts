// Someone else, clicked (plan/37-creatures.md): their creature's picture, their name, what they wear, and what may
// be done with it. A pack creature is Egg's own: wear it, or save it as a model. A made figure its owner has opened
// can be taken (a copy lands in Yours, closed, saying whose it was) and saved. A closed one says Closed and no more.
import { copyCreature } from "@egg/schema/creature";
import type { Person } from "@egg/schema/world";
import { personPartner } from "./chat.ts";
import type { Ctx } from "./ctx.ts";
import { creatureName, isMade, packOf, paint, refFor } from "./creatures.ts";
import { saveDoc, saveModel } from "./figure-files.ts";
import { addFigure, figureDoc, want } from "./figures.ts";
import { wear } from "./me.ts";
import { el, icon, iconButton } from "./parts.ts";

export function init(ctx: Ctx): void {
  const picture = el("span", "face person-face");
  const kind = el("p", "group-name person-kind");
  const title = el("h2", "person-name");
  const after = el("p", "person-after");
  const actions = el("div", "person-actions");
  const shut = iconButton("close", "Close", { className: "btn-quiet person-close", keys: "Esc" });
  const box = el("aside", "person-card glass", { "aria-label": "Person" }, picture, el("div", "person-text", {}, kind, title, after), actions, shut);
  box.hidden = true;
  ctx.ui.append(box);

  let showing: Person | null = null;
  const fail = (e: unknown): void => ctx.toast((e as Error).message);
  const button = (label: string, name: "add" | "download" | "cube" | "yes" | "thread", press: () => void, primary = false): HTMLButtonElement => {
    const b = el("button", primary ? "btn-primary" : "btn", { type: "button" }, icon(name, 15), label);
    b.addEventListener("click", press);
    return b;
  };

  const hide = (): void => {
    showing = null;
    box.hidden = true;
  };
  function draw(): void {
    if (!showing) return;
    const person = showing;
    const ref = refFor(person.look, person.name);
    const doc = isMade(ref) ? figureDoc(ref) : null;
    paint(picture, ref, person.name);
    title.textContent = person.name;
    kind.textContent = isMade(ref) ? creatureName(ref) : `${creatureName(ref)} · ${packOf(ref)}`;
    after.textContent = doc?.after ? `After ${doc.after.name}${doc.after.by ? `, ${doc.after.by}` : ""}` : "";
    after.hidden = !after.textContent;

    const parts: HTMLElement[] = [];
    // Words to this one and nobody else: a thread in the dock (chat.ts). The world takes them from someone signed in.
    if (!ctx.use.net.guest()) parts.push(button("Chat", "thread", () => { ctx.use.chat.open(personPartner(person)); hide(); }));
    if (!isMade(ref)) {
      // Egg's own creatures: anyone may be one, and anyone may keep the model.
      if (ctx.use.net.account() && ctx.me.look !== ref) parts.push(button("Wear", "yes", () => wear(ctx, ref), true));
      parts.push(button("Model", "cube", () => void saveModel(ref, creatureName(ref)).catch(fail)));
    } else if (!doc) {
      void want(ref).then(() => { if (showing === person) draw(); });
    } else if (doc.open) {
      parts.push(button("Take", "add", () => {
        if (!ctx.use.net.account()) return ctx.use.panel.signIn();
        void addFigure(copyCreature(doc, person.name)).then(() => ctx.toast("In Yours"), fail);
      }, true));
      parts.push(button("Save", "download", () => saveDoc(doc)));
      parts.push(button("Model", "cube", () => void saveModel(doc, doc.name).catch(fail)));
    } else {
      parts.push(el("span", "pill person-closed", {}, icon("lock", 13), "Closed"));
    }
    actions.replaceChildren(...parts);
    actions.hidden = parts.length === 0;
    box.hidden = false;
  }

  ctx.on("person", ({ id }) => {
    const person = id ? ctx.use.net.people().get(id) : null;
    if (!person) return hide();
    // One card at a time on that side: a thing being read is let go.
    ctx.use.fly?.letGo();
    showing = person;
    draw();
  });
  ctx.on("read", ({ thing }) => { if (thing) hide(); });
  ctx.on("look", draw);
  ctx.on("tell", (told) => {
    if (!showing) return;
    if (told.type === "gone" && told.id === showing.id) hide();
    else if (told.type === "person" && told.person.id === showing.id) {
      const changed = told.person.look !== showing.look || told.person.name !== showing.name;
      showing = told.person;
      if (changed) draw();
    }
  });
  shut.addEventListener("click", hide);
  ctx.onEscape(() => {
    if (!showing) return false;
    hide();
    return true;
  });
}
