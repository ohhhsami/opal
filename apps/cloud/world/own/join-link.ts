import type { Ctx } from "../ctx.ts";
import { el, icon } from "../parts.ts";
import { go } from "./worlds.ts";

/** Inside Opal the visitor keeps their own session when following an invite. */
export function joinLink(ctx: Ctx) {
  const open = el("button", "btn", { type: "button" }, icon("together", 16), "Join a world");
  const link = el("input", "field", { placeholder: "World invite link", "aria-label": "World invite link", required: "", type: "url" });
  const form = el("form", "group", {}, link, el("button", "btn-primary", { type: "submit" }, "Join"));
  form.hidden = true;
  open.onclick = () => { form.hidden = !form.hidden; if (!form.hidden) link.focus(); };
  link.oninput = () => link.setCustomValidity("");
  form.onsubmit = e => {
    e.preventDefault();
    const url = URL.parse(link.value.trim());
    const id = url?.origin === location.origin && /^\/w\/([a-z2-7]{16})\/?$/.exec(url.pathname)?.[1];
    if (id) go(ctx, id);
    else { link.setCustomValidity("Use a world link from this network"); link.reportValidity(); }
  };
  return el("div", "stack", {}, open, form);
}
