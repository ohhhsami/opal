// A hatchling's screen: the desktop of its cloud computer, live. Watching by default. Taking control hands it the
// keyboard and pointer, to sign in somewhere or pass a check a hatchling must not pass itself. A machine that is
// asleep takes a while to wake, and one being built longer: the screen keeps trying until it answers.
import { useEffect, useRef, useState } from "react";
import "./screen.css";

export type ScreenStatus = "waking" | "live" | "asleep";

// noVNC ships no types. This is the part of its RFB class the screen uses.
export type Rfb = {
  viewOnly: boolean;
  scaleViewport: boolean;
  background: string;
  focus(): void;
  disconnect(): void;
  addEventListener(type: "connect" | "disconnect" | "credentialsrequired", listener: () => void): void;
};
export type RfbClass = new (target: HTMLElement, url: string) => Rfb;

/** Loaded when a screen is first opened, so the main bundle does not carry it. */
// @ts-expect-error noVNC ships no types.
export const loadRfb = (): Promise<RfbClass> => import("@novnc/novnc").then((m) => m.default as RfbClass);

/** The daemon relays this to the cloud and adds the token. `control` picks the interactive port there. */
export const screenUrl = (hatchling: string, control: boolean): string =>
  `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/cloud/${encodeURIComponent(hatchling)}/screen${control ? "?control=1" : ""}`;

/** How long the screen keeps trying a machine that does not answer yet. A first build takes about five minutes. */
export const KEEP_TRYING_MS = 8 * 60_000;

export function Screen({ hatchling, control, attempt = 0, onStatus }: { hatchling: string; control: boolean; attempt?: number; onStatus?: (s: ScreenStatus) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const report = useRef(onStatus);
  report.current = onStatus;

  useEffect(() => {
    if (!host.current) return;
    const frame = host.current;
    let rfb: Rfb | null = null;
    let view: HTMLDivElement | null = null;
    let over = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const began = Date.now();
    const say = (s: ScreenStatus) => { if (!over) report.current?.(s); };
    const connect = (RFB: RfbClass) => {
      if (over) return;
      // Each connection draws into its own element, so an old one never lingers under a new one.
      view?.remove();
      view = document.createElement("div");
      view.className = "screen-view";
      frame.append(view);
      const made = new RFB(view, screenUrl(hatchling, control));
      rfb = made;
      let live = false;
      made.viewOnly = !control;
      made.scaleViewport = true;
      made.background = "transparent";
      made.addEventListener("connect", () => { live = true; say("live"); if (control && !over) made.focus(); });
      made.addEventListener("credentialsrequired", () => made.disconnect());
      made.addEventListener("disconnect", () => {
        rfb = null;
        if (over) return;
        // Never answered, or dropped: try again while the machine may still be waking.
        if (Date.now() - began < KEEP_TRYING_MS) { say("waking"); retry = setTimeout(() => connect(RFB), live ? 1000 : 2500); }
        else say("asleep");
      });
    };
    say("waking");
    void loadRfb().then(connect).catch(() => say("asleep"));
    return () => { over = true; if (retry) clearTimeout(retry); rfb?.disconnect(); view?.remove(); };
  }, [hatchling, control, attempt]);

  return <div className="screen-frame" ref={host} />;
}
