// What a bullet's button opens during setup (plan/48-onboarding.md): the app's own sheet, over the whole view.
import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { Sheet } from "../views/overlays.tsx";

export function Popup({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    // Escape shuts it, except in a terminal, where the program there is the one being told.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing && !(e.target as Element | null)?.closest?.(".terminal-frame")) onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  // The setup sheet is moved and blurred, which would hold a fixed layer inside it: the pop-up goes beside it, in setup's own colours.
  return createPortal(<Sheet wide title={title} onClose={onClose}><div className="onb-links">{children}</div></Sheet>, document.querySelector(".onb") ?? document.body);
}
