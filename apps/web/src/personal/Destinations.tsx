import { Icon } from "@egg/blocks";
import { places, placeNames, type PersonalPlace } from "@egg/schema";
import { useRef, useState } from "react";
import { useStore } from "../state.ts";
import { destination, pin, usePersonal } from "./store.ts";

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
export function Destinations({ home, below, showHome }: { home: boolean; below: boolean; showHome: (below: boolean) => void }) {
  const shortcuts = useRef<HTMLDivElement>(null);
  const [tapped, expand] = useState(false);
  const s = usePersonal(),
    current = useStore((s) => s.nav.personal);
  const [focused, setFocused] = useState<string | null>(null);
  const available = places.filter(
    (k) =>
      k === focused ||
      k === current ||
      s.pins.includes(k) ||
      (k === "folders" ? s.hasDesktop || s.folders.length > 0 : s.rows.some((r) => r.kind === k)),
  );
  const homeLinks = (
    <>
      <button
        type="button"
        className="rail-item"
        aria-current={home && !below ? "page" : undefined}
        onClick={() => {
          expand(false);
          showHome(false);
        }}
      >
        <Icon name="home" size={16} />
        <span>Home</span>
      </button>
      <button
        type="button"
        className="rail-item"
        aria-current={home && below ? "page" : undefined}
        onClick={() => {
          expand(false);
          showHome(true);
        }}
      >
        <Icon name="layout-dashboard" size={16} />
        <span>Mission Control</span>
      </button>
    </>
  );
  if (!available.length) return homeLinks;
  return (
    <div
      className="rail-shortcuts"
      ref={shortcuts}
      data-tapped={tapped || undefined}
      role="group"
      aria-label="Workspace shortcuts"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) expand(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          expand(false);
          shortcuts.current?.querySelector<HTMLButtonElement>(".rail-shortcut-trigger")?.focus();
        }
      }}
    >
      {homeLinks}
      <button
        className="rail-item rail-shortcut-trigger"
        type="button"
        aria-label={current ? placeNames[current] + " shortcuts" : "Workspace shortcuts"}
        onClick={() => {
          expand(true);
          requestAnimationFrame(() => shortcuts.current?.querySelector<HTMLButtonElement>(".rail-row .rail-item")?.focus());
        }}
      >
        <Icon name={current ? icons[current] : "layout-grid"} size={16} />
      </button>
      {available.map((k) => (
        <div
          className="rail-row"
          key={k}
          onFocus={() => setFocused(k)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null);
          }}
        >
          <button
            type="button"
            className="rail-item"
            aria-current={current === k ? "page" : undefined}
            onClick={() => {
              expand(false);
              destination(k);
            }}
          >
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
    </div>
  );
}
