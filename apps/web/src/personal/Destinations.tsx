import { Icon } from "@egg/blocks";
import { places, placeNames, type PersonalPlace } from "@egg/schema";
import { useState } from "react";
import { useStore } from "../state.ts";
import { destination, opened, pin, usePersonal } from "./store.ts";

export const icons: Record<PersonalPlace, string> = {
  calendar: "calendar",
  tasks: "list-checks",
  inbox: "mail",
  waiting: "clock",
  passes: "credit-card",
  lists: "list",
  folders: "folder",
  curios: "sparkles",
};
export function Destinations() {
  const s = usePersonal(),
    current = useStore((s) => s.nav.personal);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, showAll] = useState(false);
  const available = places.filter(
    (k) =>
      ((k === "calendar" || k === "curios") && !!s.workspace) ||
      k === focused ||
      k === current ||
      opened.has(k) ||
      s.pins.includes(k) ||
      (k === "folders" ? s.hasItems : s.rows.some((r) => r.kind === k)),
  );
  return (
    <>
      {(all ? places : available).map((k) => (
        <div
          className="rail-row"
          key={k}
          onFocus={() => setFocused(k)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null);
          }}
        >
          <button type="button" className="rail-item" aria-current={current === k ? "page" : undefined} onClick={() => destination(k)}>
            <Icon name={icons[k]} size={16} />
            <span>{placeNames[k]}</span>
          </button>
          <button
            className="rail-pin"
            aria-label={(s.pins.includes(k) ? "Unpin " : "Pin ") + placeNames[k]}
            aria-pressed={s.pins.includes(k)}
            onClick={() => pin(k, !s.pins.includes(k))}
          >
            <Icon name="pin" size={14} filled={s.pins.includes(k)} />
          </button>
        </div>
      ))}
      {s.workspace && available.length < places.length && (
        <button type="button" className="rail-item" aria-expanded={all} onClick={() => showAll(!all)}>
          <Icon name={all ? "chevron-up" : "layout-grid"} size={16} />
          <span>{all ? "Fewer views" : "All views"}</span>
        </button>
      )}
    </>
  );
}
