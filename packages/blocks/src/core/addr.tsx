// Every rendered block and field carries a stable address. Mouse hover, keyboard focus and the hand pointer
// all set the same focus signal from it. Nothing else knows which source was used.
import type { CSSProperties, ReactNode } from "react";
import { useEgg } from "./runtime.ts";

type Props = { addr: string; kind: string; label: string; why?: string; className?: string; style?: CSSProperties; children: ReactNode; as?: "div" | "span" | "td" | "th" | "section" | "li" };

export function Addr({ addr, kind, label, why, className, style, children, as: Tag = "div" }: Props) {
  const rt = useEgg();
  const set = (source: "mouse" | "keyboard") => rt.setFocus({ ref: addr, kind, label, source });
  return (
    <Tag className={className} style={style} data-egg-ref={addr} data-egg-kind={kind} data-egg-label={label} data-egg-why={why}
      onMouseEnter={() => set("mouse")} onFocus={() => set("keyboard")}>
      {children}
    </Tag>
  );
}
