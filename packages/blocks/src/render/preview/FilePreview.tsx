// A file shown as what it is, inside Egg: a document as its pages, a sheet as its sheets, a deck slide by slide,
// a video playing. Full screen and download sit in the corner. What cannot be shown is offered for download.
import { type FileLook, lookOf } from "@egg/schema";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Icon } from "../../core/icon.tsx";
import { useEgg } from "../../core/runtime.ts";
import { aboutFile, sizeText, useLoaded } from "./load.ts";
import { AudioPreview, HtmlPreview, LottiePreview, PicturePreview, TextPreview, VideoPreview } from "./media.tsx";

const PdfPreview = lazy(() => import("./documents.tsx").then((m) => ({ default: m.PdfPreview })));
const WordPreview = lazy(() => import("./documents.tsx").then((m) => ({ default: m.WordPreview })));
const SlidesPreview = lazy(() => import("./documents.tsx").then((m) => ({ default: m.SlidesPreview })));
const SheetPreview = lazy(() => import("./sheet.tsx").then((m) => ({ default: m.SheetPreview })));

const ICONS: Record<FileLook, string> = { pdf: "file-text", word: "file-text", sheet: "table", slides: "image", image: "image", video: "video", audio: "music", lottie: "sparkles", html: "code", markdown: "file-text", text: "code", other: "file" };

function Body({ look, url, name, rows, onError }: { look: FileLook; url: string; name: string; rows: number; onError: (e: string) => void }) {
  switch (look) {
    case "pdf": return <PdfPreview url={url} onError={onError} />;
    case "word": return <WordPreview url={url} onError={onError} />;
    case "slides": return <SlidesPreview url={url} onError={onError} />;
    case "sheet": return <SheetPreview url={url} />;
    case "image": return <PicturePreview url={url} name={name} />;
    case "video": return <VideoPreview url={url} />;
    case "audio": return <AudioPreview url={url} />;
    case "lottie": return <LottiePreview url={url} onError={onError} />;
    case "html": return <HtmlPreview url={url} rows={rows} />;
    case "markdown": case "text": return <TextPreview url={url} markdown={look === "markdown"} />;
    case "other": return null;
  }
}

/** Nothing to show inside Egg: what it is, how big, and the way to take it. */
function Plain({ name, size, look }: { name: string; size?: number; look: FileLook }) {
  return (
    <div className="egg-preview-none">
      <Icon name={ICONS[look]} size={28} />
      <span className="egg-preview-name">{name}</span>
      {size !== undefined && <span className="egg-ink-3 egg-num">{sizeText(size)}</span>}
    </div>
  );
}

export function FilePreview({ file, rows, title }: { file: string; rows: number; title?: string }) {
  const rt = useEgg();
  const url = rt.fileUrl(file);
  const box = useRef<HTMLDivElement>(null);
  const { value: about, error } = useLoaded(url, () => aboutFile(url));
  const [failed, setFailed] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  useEffect(() => setFailed(null), [url]);
  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const toggle = async () => {
    const el = box.current;
    if (!el) return;
    if (document.fullscreenElement === el) { await document.exitFullscreen(); return; }
    try { await el.requestFullscreen(); } catch { rt.toast("Full screen unavailable"); }
  };
  const name = about?.name ?? title ?? "File";
  const look = about ? lookOf(about.name, about.mime) : "other";
  const shown = about && look !== "other" && !failed;
  return (
    <div ref={box} className="egg-preview" data-look={look} data-full={full || undefined} style={{ height: `calc(var(--egg-row) * ${rows})` }}>
      {shown ? <Suspense fallback={<div className="egg-preview-wait" />}><Body look={look} url={url} name={name} rows={rows} onError={(e) => { console.warn(`Preview of ${name}:`, e); setFailed(e); }} /></Suspense>
        : about || error ? <Plain name={name} size={about?.size} look={look} /> : <div className="egg-preview-wait" />}
      <div className="egg-preview-tools">
        <a className="egg-icon-button" href={`${url}?download`} download={name} aria-label="Download" title="Download"><Icon name="arrow-down" size={15} /></a>
        {shown && <button type="button" className="egg-icon-button" aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} onClick={() => void toggle()}><Icon name={full ? "full-screen-exit" : "full-screen"} size={15} /></button>}
      </div>
    </div>
  );
}
