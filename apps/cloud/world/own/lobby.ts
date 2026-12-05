import type { OwnSeen, WorldEntry } from "@egg/schema/own-world";
import { inEgg, tellEgg, token } from "../api.ts";
import { el } from "../parts.ts";
import { getEntry, getWorld, requestEntry, OwnError } from "./api.ts";

/** The room and its media connections start only after admission. */
export async function awaitEntry(world: string): Promise<OwnSeen> {
  try { return await getWorld(world); }
  catch (error) { if (!(error instanceof OwnError) || error.status !== 404) throw error; }
  let { entry } = await getEntry(world);
  if (entry === "enter") return getWorld(world);
  const loader = document.querySelector<HTMLElement>(".loader")!;
  const status = el("strong", "sheet-title");
  const action = el("button", "btn-primary", { type: "button" });
  const leave = el("a", "btn", { href: "/world" }, "Everyone");
  if (inEgg) leave.hash = new URLSearchParams(token ? { egg: "", t: token } : { egg: "" }).toString();
  loader.append(status, action, leave);
  loader.setAttribute("aria-label", "Private world");
  await new Promise<void>((resolve, reject) => {
    let generation = 0;
    function show(next: WorldEntry, cancelled = false) {
      const current = ++generation;
      const declined = !cancelled && next === "ask" && entry === "waiting";
      entry = next;
      if (entry === "enter") { status.remove(); action.remove(); leave.remove(); resolve(); return; }
      status.textContent = entry === "waiting" ? "Waiting for the owner" : declined ? "Request declined" : "Private world";
      action.disabled = false;
      action.textContent = entry === "sign-in" ? "Sign in to join" : entry === "waiting" ? "Cancel request" : "Ask to join";
      if (entry === "waiting") window.setTimeout(async () => {
        if (current !== generation) return;
        try {
          const result = await getEntry(world);
          if (current === generation) show(result.entry);
        } catch (error) { if (current === generation) reject(error); }
      }, 2000);
    }
    action.onclick = () => {
      if (entry === "sign-in") {
        if (inEgg) tellEgg({ type: "egg:sign-in", world });
        else location.assign("/account?next=" + encodeURIComponent(location.pathname));
        return;
      }
      action.disabled = true;
      generation++;
      const cancel = entry === "waiting";
      void requestEntry(world, cancel).then(result => show(result.entry, cancel), reject);
    };
    show(entry);
  });
  return getWorld(world);
}
