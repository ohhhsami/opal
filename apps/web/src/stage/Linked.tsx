import type { ReactNode } from "react";

/** Markdown links `[label](url)`, bare http(s) URLs and bare `www.` hosts. */
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/g;
const TRAILING = /[.,;:!?)\]}'"]+$/;

/** Text with its links made clickable. */
export function Linked({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    const start = m.index ?? 0;
    let raw = m[0];
    let label = m[1];
    let href = m[2];
    if (!href) {
      const tail = raw.match(TRAILING)?.[0] ?? "";
      raw = raw.slice(0, raw.length - tail.length);
      label = raw;
      href = raw.startsWith("www.") ? `https://${raw}` : raw;
    }
    if (start > at) out.push(text.slice(at, start));
    out.push(<a key={start} className="bubble-link" href={href} target="_blank" rel="noreferrer noopener">{label}</a>);
    at = start + raw.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}
