import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from "react";

const limitPage = (page: number, count: number) => Math.max(0, Math.min(page, count - 1));
const columnGap = (content: HTMLElement) => Number.parseFloat(getComputedStyle(content).columnGap);

function pagesOf(content: HTMLElement, target: Element | Range): number[] {
  const rect = content.getBoundingClientRect();
  if (!rect.width || !content.hasAttribute("data-paged")) return [];
  const stride = rect.width * (1 + columnGap(content) / content.clientWidth);
  return Array.from(target.getClientRects(), (part) => Math.floor((part.left - rect.left + 1) / stride));
}

/** The browser breaks the live record into columns, so even a single paragraph can run onto the next page. */
export function RecordPages({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLElement>(null);
  const [count, setCount] = useState(1);
  const [at, setAt] = useState(0);
  const page = limitPage(at, count);

  useLayoutEffect(() => {
    const box = frame.current!;
    const pane = viewport.current!;
    const text = content.current!;
    const bar = controls.current!;
    const fit = () => {
      const room = box.clientHeight;
      if (!box.clientWidth || room <= bar.offsetHeight) return;
      text.removeAttribute("data-paged");
      pane.style.removeProperty("--record-page-height");
      let pages = 1;
      if (text.offsetHeight > room) {
        pane.style.setProperty("--record-page-height", `${room - bar.offsetHeight}px`);
        text.setAttribute("data-paged", "");
        pages += Math.round((text.scrollWidth - text.clientWidth) / (text.clientWidth + columnGap(text)));
      }
      setCount(pages);
      setAt((n) => limitPage(n, pages));
    };

    let pending = 0;
    const schedule = () => {
      if (pending) return;
      pending = requestAnimationFrame(() => { pending = 0; fit(); });
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(box);
    resize.observe(bar);
    // An opened fold, an edit, or a late image can change the breaks without resizing the panel.
    const changed = new MutationObserver(schedule);
    changed.observe(text, { subtree: true, childList: true, characterData: true });
    const show = (e: Event) => {
      const [target] = pagesOf(text, (e as CustomEvent<Element | Range>).detail);
      if (target === undefined) return;
      e.preventDefault();
      setAt(target);
    };
    text.addEventListener("egg:show-in-reader", show);
    text.addEventListener("load", schedule, true);
    document.fonts.addEventListener("loadingdone", schedule);
    fit();
    return () => {
      cancelAnimationFrame(pending);
      resize.disconnect();
      changed.disconnect();
      text.removeEventListener("egg:show-in-reader", show);
      text.removeEventListener("load", schedule, true);
      document.fonts.removeEventListener("loadingdone", schedule);
    };
  }, []);

  // When Tab reaches a control on another page, bring that page into view. A long editor can span several pages.
  const showFocused = (target: HTMLElement) => {
    const text = content.current;
    if (count < 2 || !text?.contains(target)) return;
    const pages = pagesOf(text, target);
    if (pages.length && !pages.includes(page)) setAt(limitPage(pages[0]!, count));
  };

  return (
    <div className="egg-record-pages" ref={frame}>
      <div className="egg-record-page-window" ref={viewport}>
        <div className="egg-record-page-content" ref={content} style={{ "--record-page": page } as CSSProperties} onFocusCapture={(e) => showFocused(e.target)}>
          {children}
        </div>
      </div>
      <nav className="egg-record-page-controls" ref={controls} aria-label="Record pages" data-visible={count > 1 || undefined} inert={count < 2}>
        <button type="button" className="egg-button" disabled={page === 0} onClick={() => setAt((n) => limitPage(n - 1, count))}>Back</button>
        <span className="egg-num" role="status">{page + 1} / {count}</span>
        <button type="button" className="egg-button" disabled={page === count - 1} onClick={() => setAt((n) => limitPage(n + 1, count))}>Next</button>
      </nav>
    </div>
  );
}
