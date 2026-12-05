import { Icon } from "@egg/blocks";
import { useEffect, useState } from "react";
import { dateOf } from "./Calendar.tsx";
import { act, invalidate, openOriginal, usePersonal } from "./store.ts";
export function useLive() {
  const s = usePersonal();
  const rows = s.rows.filter(
    (r) => r.kind === "live" && r.expires! > Date.now() && r.preview && dateOf(r.preview).toDateString() === new Date().toDateString(),
  );
  const [, tick] = useState(0);
  const expires = Math.min(...rows.map((r) => r.expires!), new Date().setHours(24, 0, 0, 0));
  useEffect(() => {
    const t = setTimeout(
      () => {
        tick((n) => n + 1);
        invalidate();
      },
      Math.max(1, expires - Date.now() + 1),
    );
    return () => clearTimeout(t);
  }, [expires]);
  return rows;
}
export function LiveCards({ bell }: { bell: boolean }) {
  const rows = useLive().filter((r) => bell || !r.collapsed);
  return rows.map((r) => (
    <aside className="pw-live" key={r.key} data-bell={bell || undefined}>
      <div className="pw-live-head">
        <span className="pw-live-label">
          <i aria-hidden="true" />
          Live
        </span>
        <time dateTime={r.preview}>{dateOf(r.preview!).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time>
        {!r.collapsed && (
          <button type="button" className="egg-icon-button" aria-label="Hide" title="Hide in bell" onClick={() => void act(r, "collapse")}>
            <Icon name="x" size={13} />
          </button>
        )}
      </div>
      <button type="button" className="pw-live-track" aria-label={`Track ${r.title}`} onClick={() => openOriginal(r.source)}>
        <span>{r.title}</span>
        <Icon name="chevron-right" size={15} />
      </button>
    </aside>
  ));
}
