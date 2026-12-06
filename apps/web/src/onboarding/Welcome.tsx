// Opal's mark in setup (plan/48-onboarding.md): large under "Welcome to", where the scene's subject will be, while
// only loose stars are there; then at the top left, where the app keeps it. It is the app's own mark, and it is one
// mark that travels, there and back, so the owner sees where it went.
import { useRef } from "react";
import { OpalBrand } from "../views/OpalBrand.tsx";
import { PALETTE } from "./glyphs.ts";

export function Welcome({ away }: { away: boolean }) {
  // It stands still while it first greets; once it has been away, coming back is a move too.
  const been = useRef(away);
  been.current ||= away;
  return (
    <div className="onb-brand" data-away={away ? "" : undefined} data-back={!away && been.current ? "" : undefined}>
      <span className="onb-brand-mark">
        <span className="onb-welcome">Welcome to</span>
        <OpalBrand accent={PALETTE[0]} />
      </span>
    </div>
  );
}
