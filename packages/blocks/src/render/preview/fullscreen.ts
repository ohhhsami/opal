// Chrome can leave a fullscreen canvas or iframe blank when its preview is still inside a drawn room panel.
// Move the live contents outside the room for fullscreen. The inline box keeps the card in place.
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function usePreviewFullscreen(kind: "egg-preview" | "egg-embed", unavailable: () => void) {
  const box = useRef<HTMLDivElement>(null);
  const [host] = useState(() => document.createElement("div"));
  const [full, setFull] = useState(false);

  useLayoutEffect(() => {
    const inline = box.current!;
    host.className = `${kind}-body`;
    inline.append(host);
    const changed = () => {
      const active = document.fullscreenElement === host;
      setFull(active);
      if (!host.matches(":fullscreen") && host.parentNode === document.body) {
        inline.moveBefore(host, null);
        host.classList.remove(kind, "egg-surface");
      }
    };
    host.addEventListener("fullscreenchange", changed);
    return () => {
      host.removeEventListener("fullscreenchange", changed);
      host.remove();
    };
  }, [host, kind]);

  const toggle = async () => {
    const inline = box.current;
    if (!inline) return;
    try {
      if (document.fullscreenElement === host) { await document.exitFullscreen(); return; }
      if (host.parentNode !== inline) return;
      document.body.moveBefore(host, null);
      host.classList.add(kind, "egg-surface");
      await host.requestFullscreen();
    } catch {
      if (box.current === inline && host.parentNode === document.body) {
        inline.moveBefore(host, null);
        host.classList.remove(kind, "egg-surface");
      }
      unavailable();
    }
  };

  return { box, full, toggle, contents: (children: ReactNode) => createPortal(children, host) };
}
