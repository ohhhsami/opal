// The page's last line of defence: something that cannot be drawn must never leave a white page.
import { Component, type ReactNode } from "react";

/** How long after loading a failure is taken for a passing one, and the page loads itself again. */
const ONCE_MS = 30_000;
const KEY = "egg.reloaded";

/** Whether to load again by itself: once, so a thing that fails every time does not loop. */
export function mayReload(now: number, last: string | null): boolean {
  const at = Number(last);
  return !Number.isFinite(at) || at <= 0 || now - at > ONCE_MS;
}

export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) {
    console.error("Opal could not draw this", error);
    let last: string | null = null;
    try { last = sessionStorage.getItem(KEY); } catch { /* storage is off: the button is there */ }
    if (!mayReload(Date.now(), last)) return;
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch { return; }
    location.reload();
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return <div className="app-blank"><button type="button" className="chip" onClick={() => location.reload()}>Reload</button></div>;
  }
}
