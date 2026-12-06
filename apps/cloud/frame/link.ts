// A helper's screen through a private link: the picture, the pointer, a keyboard for a phone, the time left and Done.
// The page is src/links/pages.ts. Design: plan/52-private-links.md.
import type { LinkState } from "@egg/schema";
// @ts-expect-error noVNC ships no types.
import RFB from "@novnc/novnc";

// The part of noVNC's RFB class this page uses.
type Rfb = {
  scaleViewport: boolean;
  background: string;
  focus(): void;
  disconnect(): void;
  sendKey(keysym: number, code: string | null, down?: boolean): void;
  addEventListener(type: "connect" | "disconnect" | "credentialsrequired", listener: () => void): void;
};
const Screen = RFB as new (target: HTMLElement, url: string) => Rfb;

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const frame = at<HTMLDivElement>("screen");
const left = at<HTMLSpanElement>("left");
const say = at<HTMLParagraphElement>("say");
const typed = at<HTMLInputElement>("typed");
const keys = at<HTMLButtonElement>("keys");
const done = at<HTMLButtonElement>("done");

/** A machine that is asleep takes a while to wake: the screen keeps trying for as long as the link lives. */
const RETRY_MS = 2500;
/** What the hidden field always holds, so that a phone's backspace has something to take. */
const HELD = " ";
const KEY: Record<string, number> = { Enter: 0xff0d, Backspace: 0xff08, Tab: 0xff09, Escape: 0xff1b, ArrowLeft: 0xff51, ArrowUp: 0xff52, ArrowRight: 0xff53, ArrowDown: 0xff54 };

let rfb: Rfb | null = null;
let live = false;
let over = false;
let until = 0;

function ended(): void {
  if (over) return;
  over = true;
  rfb?.disconnect();
  location.replace("/l/");
}

/** The link's own word on how long is left. No answer means it is gone. */
async function state(): Promise<void> {
  const res = await fetch("/l/state", { cache: "no-store" }).catch(() => null);
  if (!res) return;
  if (!res.ok) return ended();
  until = Date.parse(((await res.json()) as LinkState).until);
}

function tick(): void {
  if (over || !until) return;
  const ms = until - Date.now();
  if (ms <= 0) return ended();
  const seconds = Math.ceil(ms / 1000);
  left.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function connect(): void {
  if (over) return;
  const view = document.createElement("div");
  view.className = "link-view";
  frame.replaceChildren(view);
  const made = new Screen(view, `wss://${location.host}/l/screen`);
  rfb = made;
  made.scaleViewport = true;
  made.background = "transparent";
  made.addEventListener("connect", () => { live = true; say.textContent = ""; });
  made.addEventListener("credentialsrequired", () => made.disconnect());
  made.addEventListener("disconnect", () => {
    if (over || rfb !== made) return;
    live = false;
    say.textContent = "Waking";
    void state();
    setTimeout(connect, RETRY_MS);
  });
}

const symOf = (point: number): number => ((point >= 0x20 && point <= 0x7e) || (point >= 0xa0 && point <= 0xff) ? point : 0x01000000 | point);

/** What a phone's keyboard wrote into the hidden field, sent on as keys. */
function taken(): void {
  const value = typed.value;
  typed.value = HELD;
  if (!live || !rfb) return;
  if (value.length < HELD.length) return rfb.sendKey(KEY.Backspace!, "Backspace");
  for (const char of value.slice(HELD.length)) rfb.sendKey(char === "\n" ? KEY.Enter! : symOf(char.codePointAt(0)!), null);
}

typed.value = HELD;
typed.addEventListener("input", (event) => { if (!(event as InputEvent).isComposing) taken(); });
typed.addEventListener("compositionend", taken);
typed.addEventListener("keydown", (event) => {
  const sym = KEY[event.key];
  if (sym === undefined || event.key === "Backspace" || !live || !rfb) return;
  event.preventDefault();
  rfb.sendKey(sym, event.code || null);
});
keys.addEventListener("click", () => typed.focus());
frame.addEventListener("pointerdown", () => { if (document.activeElement === typed) typed.blur(); });

done.addEventListener("click", async () => {
  done.disabled = true;
  const res = await fetch("/l/done", { method: "POST" }).catch(() => null);
  if (!res?.ok && res?.status !== 404) { done.disabled = false; return; }
  ended();
});

say.textContent = "Waking";
void state().then(tick);
setInterval(tick, 500);
setInterval(() => void state(), 15_000);
connect();
