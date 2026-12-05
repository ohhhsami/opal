import { Icon, ICONS } from "@egg/blocks";
import { useLayoutEffect, useRef } from "react";
import type { Point } from "./DesktopSurface.tsx";

export type MenuAction = { label: string; glyph: string; run: () => void };
export function DesktopMenu({ point, actions, close }: { point: Point; actions: MenuAction[]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showPopover();
    const box = el.getBoundingClientRect();
    el.style.left = Math.max(4, Math.min(point.x, window.innerWidth - box.width - 4)) + "px";
    el.style.top = Math.max(4, Math.min(point.y, window.innerHeight - box.height - 4)) + "px";
    el.querySelector("button")?.focus();
  }, [point]);
  return (
    <div
      ref={ref}
      className="desk-menu egg-surface"
      role="menu"
      aria-label="Desktop actions"
      popover="auto"
      onToggle={(e) => {
        if (e.newState === "closed") close();
      }}
      onKeyDown={(e) => {
        if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const buttons = Array.from(e.currentTarget.querySelectorAll("button")),
          index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : (index + (e.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length
        ]?.focus();
      }}
    >
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          role="menuitem"
          onClick={() => {
            close();
            a.run();
          }}
        >
          <Icon name={a.glyph} size={16} />
          {a.label}
        </button>
      ))}
    </div>
  );
}

const choices = [
  "folder",
  "file-text",
  "home",
  "briefcase",
  "bookmark",
  "star",
  "heart",
  "camera",
  "image",
  "music",
  "globe",
  "sparkles",
  "calendar",
  "clock",
  "mail",
  "wallet",
  "book",
  "map-pin",
  "table",
  "check",
  "coffee",
  "leaf",
  "sun",
  "moon",
  "flag",
  "gift",
  "cube",
  "palette",
];
export function DesktopIconPicker({
  name,
  choose,
  image,
  reset,
  close,
}: {
  name: string;
  choose: (icon: string) => void;
  image: () => void;
  reset: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="fb-dialog egg-surface" aria-label={"Change icon for " + name} onCancel={close}>
      <header>
        <h2>Change icon</h2>
        <button className="egg-icon-button" aria-label="Close" onClick={close}>
          <Icon name="x" size={16} />
        </button>
      </header>
      <div className="desk-icon-choices">
        {choices
          .filter((icon) => (ICONS as readonly string[]).includes(icon))
          .map((icon) => (
            <button type="button" key={icon} className="egg-icon-button" aria-label={icon} title={icon} onClick={() => choose(icon)}>
              <Icon name={icon} size={23} />
            </button>
          ))}
      </div>
      <footer>
        <button className="egg-bare" onClick={reset}>
          Restore original
        </button>
        <button className="egg-button" onClick={image}>
          Choose image…
        </button>
      </footer>
    </dialog>
  );
}
