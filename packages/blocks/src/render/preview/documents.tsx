// Documents shown as they print: a PDF page by page, a Word file as its pages, a deck one slide at a time.
// Each library loads only when a file of its kind is first shown.
import { type RefObject, useEffect, useRef, useState } from "react";
import { Icon } from "../../core/icon.tsx";
import { bytesOf } from "./load.ts";

/** The box's width, once known, changing only when it changes by more than a few pixels. */
function useWidth(box: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth((w) => { const next = Math.round(el.clientWidth); return Math.abs(next - w) > 8 ? next : w; }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return width;
}

const MAX_PDF_PAGES = 60;

export function PdfPreview({ url, onError }: { url: string; onError: (e: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  useEffect(() => {
    const el = box.current;
    if (!el || !width) return;
    let live = true;
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
      const task = pdfjs.getDocument({ data: new Uint8Array(await bytesOf(url)) });
      const doc = await task.promise;
      el.replaceChildren();
      for (let i = 1; i <= Math.min(doc.numPages, MAX_PDF_PAGES) && live; i++) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const scale = (width / base.width) * devicePixelRatio;
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.className = "egg-preview-page";
        el.append(canvas);
        await page.render({ canvas, viewport }).promise;
      }
      // pdf.js 6 closes a document through the task that loaded it.
      void task.destroy();
    })().catch((e: unknown) => { if (live) onError(e instanceof Error ? e.message : "Could not open"); });
    return () => { live = false; };
  }, [url, width]);
  return <div ref={box} className="egg-preview-pages" />;
}

export function WordPreview({ url, onError }: { url: string; onError: (e: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [pageWidth, setPageWidth] = useState(0);
  useEffect(() => {
    const el = pages.current;
    if (!el) return;
    let live = true;
    void (async () => {
      const { renderAsync } = await import("docx-preview");
      const blob = new Blob([await bytesOf(url)]);
      if (!live) return;
      el.replaceChildren();
      await renderAsync(blob, el, el, { className: "egg-docx", inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, renderChanges: false, renderComments: false });
      // The printed width, as written, unaffected by the zoom below.
      const first = el.querySelector<HTMLElement>("section.egg-docx");
      if (live && first) setPageWidth(parseFloat(getComputedStyle(first).width) || 0);
    })().catch((e: unknown) => { if (live) onError(e instanceof Error ? e.message : "Could not open"); });
    return () => { live = false; };
  }, [url]);
  // The pages keep their printed size and are scaled to the space they have. The box is measured; only the pages zoom.
  const zoom = pageWidth && width ? Math.min(1.5, (width - 24) / pageWidth) : 1;
  return <div ref={box} className="egg-preview-word"><div ref={pages} style={{ zoom, visibility: pageWidth ? undefined : "hidden" }} /></div>;
}

export function SlidesPreview({ url, onError }: { url: string; onError: (e: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const deck = useRef<{ renderSlide: (i: number) => Promise<void>; destroy: () => void } | null>(null);
  const [at, setAt] = useState(0);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    void (async () => {
      const { PptxViewer, parseZip, buildPresentation, RECOMMENDED_ZIP_LIMITS } = await import("@aiden0z/pptx-renderer");
      const bytes = await bytesOf(url);
      if (!live) return;
      const viewer = new PptxViewer(el, { fitMode: "contain" });
      viewer.load(buildPresentation(await parseZip(bytes, RECOMMENDED_ZIP_LIMITS)));
      if (!live) { viewer.destroy(); return; }
      deck.current = viewer;
      setAt(0);
      setCount(viewer.slideCount);
      await viewer.renderSlide(0);
    })().catch((e: unknown) => { if (live) onError(e instanceof Error ? e.message : "Could not open"); });
    return () => { live = false; deck.current?.destroy(); deck.current = null; setCount(0); };
  }, [url]);
  useEffect(() => { if (count) void deck.current?.renderSlide(at); }, [at, count]);
  const go = (step: number) => setAt((i) => Math.max(0, Math.min(count - 1, i + step)));
  return (
    <div className="egg-preview-slides" tabIndex={0} onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); e.stopPropagation(); go(1); } if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); go(-1); } }}>
      <div ref={box} className="egg-preview-slide" />
      {count > 1 && (
        <div className="egg-preview-steps">
          <button type="button" className="egg-icon-button" aria-label="Previous" disabled={at === 0} onClick={() => go(-1)}><Icon name="chevron-left" size={15} /></button>
          <span className="egg-num">{at + 1} / {count}</span>
          <button type="button" className="egg-icon-button" aria-label="Next" disabled={at >= count - 1} onClick={() => go(1)}><Icon name="chevron-right" size={15} /></button>
        </div>
      )}
    </div>
  );
}
