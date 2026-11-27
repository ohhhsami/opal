// The live pictures for the room's TVs (plan/22-room-life.md, "TV and console"). The shell says which hatchlings
// have a TV; this keeps a view-only screen open for the first few of them, in an element nobody sees, and hands
// the shell each one's canvas to copy from. Nothing is open while the room is out of view or the window hidden.
import type { TvScreens } from "@egg/shell";
import { hatchlingOf } from "./room.ts";
import { KEEP_TRYING_MS, loadRfb, type Rfb, screenUrl } from "./Screen.tsx";

/** At most this many live pictures at once: each is a stream from a machine in the cloud. */
export const LIVE_TVS = 3;

type Open = { view: HTMLDivElement; rfb: Rfb | null; retry: ReturnType<typeof setTimeout> | null; over: boolean };

class Screens implements TvScreens {
  private open = new Map<string, Open>();
  private wanted: string[] = [];
  private box: HTMLDivElement | null = null;

  constructor() {
    document.addEventListener("visibilitychange", () => this.apply());
  }

  watch(objects: string[]): void {
    this.wanted = objects.map(hatchlingOf);
    this.apply();
  }

  canvas(object: string): HTMLCanvasElement | null {
    return this.open.get(hatchlingOf(object))?.view.querySelector("canvas") ?? null;
  }

  private apply(): void {
    const want = new Set(document.hidden ? [] : this.wanted.slice(0, LIVE_TVS));
    for (const [id, o] of this.open) if (!want.has(id)) this.close(id, o);
    for (const id of want) if (!this.open.has(id)) this.start(id);
  }

  /** Off the page, full size, so the picture is drawn whole and the TV copies it small. */
  private place(): HTMLDivElement {
    if (this.box) return this.box;
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    Object.assign(box.style, { position: "fixed", left: "-20000px", top: "0", width: "1280px", height: "800px", pointerEvents: "none" });
    document.body.append(box);
    this.box = box;
    return box;
  }

  private start(id: string): void {
    const view = document.createElement("div");
    view.style.cssText = "width:1280px;height:800px";
    this.place().append(view);
    const o: Open = { view, rfb: null, retry: null, over: false };
    this.open.set(id, o);
    const began = Date.now();
    void loadRfb().then((RFB) => {
      const connect = () => {
        if (o.over) return;
        const made = new RFB(view, screenUrl(id, false));
        o.rfb = made;
        made.viewOnly = true;
        made.scaleViewport = false;
        made.background = "transparent";
        made.addEventListener("credentialsrequired", () => made.disconnect());
        made.addEventListener("disconnect", () => {
          o.rfb = null;
          // A machine still waking does not answer yet: keep trying for a while, then leave the TV quiet.
          if (!o.over && Date.now() - began < KEEP_TRYING_MS) o.retry = setTimeout(connect, 2500);
        });
      };
      connect();
    }).catch(() => undefined);
  }

  private close(id: string, o: Open): void {
    o.over = true;
    if (o.retry) clearTimeout(o.retry);
    o.rfb?.disconnect();
    o.view.remove();
    this.open.delete(id);
  }
}

let shared: Screens | null = null;
/** One set of live pictures for the whole app. */
export const tvScreens = (): TvScreens => (shared ??= new Screens());
