// Someone here without an account (plan/35-world.md): seen by everyone under a name of their own, hearing what is
// near, sending only the glad reactions. On arrival a small card asks for the name; leaving it, they keep the one
// made by chance. They change it later from the choice of creature (me.ts).
import { tidy, WORLD_TALK } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { chosenName, keepName, nameNow } from "./guest-name.ts";
import { el, iconButton } from "./parts.ts";

/** Names the guest: kept in this browser, told to the world and to the other parts. */
export function rename(ctx: Ctx, raw: string): void {
  const name = tidy(raw, WORLD_TALK.nameMax) || nameNow();
  keepName(name);
  ctx.use.net.send({ type: "name", name });
  ctx.emit("named", { name });
}

export function init(ctx: Ctx): void {
  let card: HTMLFormElement | null = null;
  const close = (name: string): void => {
    if (!card) return;
    card.remove();
    card = null;
    rename(ctx, name);
    ctx.canvas.focus({ preventScroll: true });
  };
  const ask = (): void => {
    const field = el("input", "field guest-field", { type: "text", maxlength: String(WORLD_TALK.nameMax), placeholder: nameNow(), "aria-label": "Name", autocomplete: "nickname", enterkeyhint: "go", spellcheck: "false" });
    const go = iconButton("send", "Go", { className: "btn-primary" });
    go.type = "submit";
    const signIn = el("button", "btn-quiet", { type: "button" }, "Sign in");
    signIn.addEventListener("click", () => ctx.use.panel.signIn());
    card = el("form", "guest glass", { "aria-label": "Name" }, el("div", "guest-row", {}, field, go), signIn);
    card.addEventListener("submit", (e) => { e.preventDefault(); close(field.value); });
    ctx.ui.append(card);
    field.focus({ preventScroll: true });
  };
  // Leaving the card without a name keeps the one made by chance.
  ctx.onEscape(() => { if (!card) return false; close(""); return true; });
  ctx.canvas.addEventListener("pointerdown", () => close(""));

  // A name that is someone's account is not taken: the chosen one is forgotten and the world's is kept.
  ctx.on("tell", (told) => {
    if (told.type === "ready" && told.guest && chosenName() && told.name !== chosenName()) keepName("");
    if (told.type !== "refused" || told.what !== "name") return;
    keepName("");
    ctx.toast(told.message);
    ctx.emit("named", { name: told.name });
  });

  let asked = false;
  ctx.on("tell", (told) => {
    if (told.type !== "ready" || !told.guest || asked || ctx.inEgg) return;
    asked = true;
    if (!chosenName()) ask();
  });
}
