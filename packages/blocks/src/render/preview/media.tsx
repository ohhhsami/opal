// Files the browser plays or reads itself, and the few that need a little help: Lottie, Markdown, HTML, text.
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { EmbedFrame } from "../media.tsx";
import { parseMarkdown } from "../rich-markdown.ts";
import { textOf, useLoaded } from "./load.ts";

export const PicturePreview = ({ url, name }: { url: string; name: string }) => <img className="egg-preview-picture" src={url} alt={name} draggable={false} />;

export const VideoPreview = ({ url }: { url: string }) => <video className="egg-preview-video" src={url} controls playsInline loop preload="metadata" />;

export const AudioPreview = ({ url }: { url: string }) => <div className="egg-preview-audio"><audio src={url} controls preload="metadata" /></div>;

export function LottiePreview({ url, onError }: { url: string; onError: (e: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let player: { destroy: () => void } | null = null;
    let live = true;
    void import("@lottiefiles/dotlottie-web").then(({ DotLottie }) => {
      if (!live || !canvas.current) return;
      const p = new DotLottie({ canvas: canvas.current, src: url, autoplay: true, loop: true, layout: { fit: "contain", align: [0.5, 0.5] } });
      p.addEventListener("loadError", () => onError("Could not open"));
      player = p;
    }).catch(() => onError("Could not open"));
    return () => { live = false; player?.destroy(); };
  }, [url]);
  return <canvas ref={canvas} className="egg-preview-lottie" />;
}

const MAX_TEXT = 400_000;

export function HtmlPreview({ url, rows }: { url: string; rows: number }) {
  const { value, error } = useLoaded(url, () => textOf(url));
  if (error) return <div className="egg-preview-none">{error}</div>;
  return value === undefined ? <div className="egg-preview-wait" /> : <EmbedFrame html={value} rows={rows} scroll mini />;
}

function Markdown({ text }: { text: string }) {
  const editor = useEditor({ extensions: [StarterKit.configure({ link: { openOnClick: true } })], content: parseMarkdown(text), editable: false, editorProps: { attributes: { class: "egg-rich-body" } } }, [text]);
  return <EditorContent editor={editor} className="egg-rich egg-preview-markdown" />;
}

export function TextPreview({ url, markdown }: { url: string; markdown: boolean }) {
  const { value, error } = useLoaded(url, () => textOf(url));
  if (error) return <div className="egg-preview-none">{error}</div>;
  if (value === undefined) return <div className="egg-preview-wait" />;
  const text = value.length > MAX_TEXT ? value.slice(0, MAX_TEXT) : value;
  return markdown ? <Markdown text={text} /> : <pre className="egg-preview-text">{text}</pre>;
}
