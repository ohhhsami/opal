// Media blocks: a picture, a file, a saved link, and the sandboxed embed that is the one free-form surface.
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import type { BlockProps } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";

const isWeb = (url: string) => /^https?:\/\//i.test(url);
const rowsHigh = (rows: number) => ({ height: `calc(var(--egg-row) * ${rows})` });

/** A quiet target that takes one file and hands back its attachment. Shown only where something is missing. */
function Upload({ icon, accept, onFile }: { icon: string; accept?: string; onFile: (file: { id: string; name: string }) => void }) {
  const rt = useEgg();
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { onFile(await rt.upload(file)); } catch (err) { rt.toast(err instanceof Error ? err.message : "Upload failed"); }
  };
  return <label className="egg-upload" aria-label="Upload"><Icon name={icon} size={16} /><input type="file" hidden accept={accept} onChange={pick} /></label>;
}

const IMAGE_ROWS = { small: 4, medium: 7, large: 10 } as const;

export function ImageBlock({ c }: BlockProps<{ src: string; alt?: string; size?: keyof typeof IMAGE_ROWS }>) {
  const rt = useEgg();
  const s = useSurface();
  const [broken, setBroken] = useState<string | null>(null);
  const show = c.src && broken !== c.src;
  return (
    <div className="egg-image" style={rowsHigh(IMAGE_ROWS[c.size ?? "medium"])}>
      {show && <img src={isWeb(c.src) ? c.src : rt.fileUrl(c.src)} alt={c.alt ?? ""} loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={() => setBroken(c.src)} />}
      {!show && s.editable && <Upload icon="image" accept="image/*" onFile={(file) => s.patch(c.id, { src: file.id }, "Edit")} />}
    </div>
  );
}

const shortName = (name: string) => name.split(/\s+/).slice(0, 4).join(" ").slice(0, 60);

export function FileBlock({ c }: BlockProps<{ file: string; label?: string }>) {
  const rt = useEgg();
  const s = useSurface();
  const label = c.label ?? c.file;
  if (!c.file) return <div className="egg-file">{s.editable && <Upload icon="upload" onFile={(file) => s.patch(c.id, { file: file.id, label: shortName(file.name) }, "Edit")} />}</div>;
  const href = rt.fileUrl(c.file);
  if (!s.editable) return <div className="egg-file"><a className="egg-link egg-file-open" href={href} target="_blank" rel="noreferrer"><Icon name="file" size={16} />{label}</a></div>;
  return (
    <div className="egg-file">
      <a className="egg-icon-button" href={href} target="_blank" rel="noreferrer" aria-label={label}><Icon name="file" size={16} /></a>
      <EditText className="egg-file-label" value={label} onCommit={(next) => s.patch(c.id, { label: next }, "Edit")} />
    </div>
  );
}

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

export function Bookmark({ c }: BlockProps<{ url: string; title?: string }>) {
  const s = useSurface();
  const host = hostOf(c.url);
  const href = isWeb(c.url) ? c.url : undefined;
  const title = c.title ?? host;
  if (!s.editable) return <div className="egg-bookmark"><a className="egg-link egg-file-open" href={href} target="_blank" rel="noopener noreferrer"><Icon name="link" size={16} />{title}</a>{c.title && <span className="egg-ink-3 egg-bookmark-host">{host}</span>}</div>;
  return (
    <div className="egg-bookmark">
      <a className="egg-icon-button" href={href} target="_blank" rel="noopener noreferrer" aria-label={title}><Icon name="link" size={16} /></a>
      <EditText className="egg-file-label" value={title} onCommit={(next) => s.patch(c.id, { title: next }, "Edit")} />
      {c.title && <span className="egg-ink-3 egg-bookmark-host">{host}</span>}
    </div>
  );
}

// ---- Embed ----

/** No network at all, from inside the document itself. The sandbox on the frame keeps it away from the app. */
export const EMBED_CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'";

let tokenNames: string[] = [];
/** Every token the loaded styles define, so a theme's own additions reach the embed too. */
function namesOfTokens(): string[] {
  if (tokenNames.length) return tokenNames;
  const found = new Set<string>();
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSImportRule) { if (rule.styleSheet) walk(rule.styleSheet.cssRules); }
      else if (rule instanceof CSSStyleRule) { for (const name of rule.style) if (name.startsWith("--egg-")) found.add(name); }
      else if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* a sheet from another origin cannot be read */ } }
  return (tokenNames = [...found]);
}

/** The tokens as they resolve at `el`, written as declarations for the embed's `:root`. */
export function tokensAt(el: HTMLElement): string {
  const style = getComputedStyle(el);
  const scheme = style.colorScheme && style.colorScheme !== "normal" ? [`color-scheme:${style.colorScheme}`] : [];
  return [...namesOfTokens().map((name) => [name, style.getPropertyValue(name).trim()] as const)
    .filter(([, value]) => value && !/[<>{};]/.test(value)).map(([name, value]) => `${name}:${value}`), ...scheme].join(";");
}

/** The whole document an embed runs in: the policy first, then the tokens, then the given HTML. */
export function embedDocument(html: string, tokens: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${EMBED_CSP}">`
    + `<style>:root{${tokens}}*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:transparent}`
    + `body{font:var(--egg-text)/var(--egg-leading) var(--egg-font);color:var(--egg-ink);-webkit-font-smoothing:antialiased}</style></head><body>${html}</body></html>`;
}

/** One-off HTML in a frame with scripts but no origin, no network and a fixed height in rows. */
export function EmbedFrame({ html, rows }: { html: string; rows: number }) {
  const rt = useEgg();
  const box = useRef<HTMLDivElement>(null);
  const [tokens, setTokens] = useState<string | null>(null);
  // Read once the commit's effects have all run, and again whenever the theme is changed from settings.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const read = () => { if (live) setTokens(tokensAt(el)); };
    queueMicrotask(read);
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["data-egg-mode", "data-egg-accent", "data-egg-type", "data-egg-density"] });
    return () => { live = false; watch.disconnect(); };
  }, [rt.dark]);
  return (
    <div ref={box} className="egg-embed" style={rowsHigh(rows)}>
      {tokens !== null && <iframe title="Embed" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={embedDocument(html, tokens)} />}
    </div>
  );
}

const EMBED_ROWS = { small: 5, medium: 8, large: 12 } as const;

export function Embed({ c }: BlockProps<{ html: string; size?: keyof typeof EMBED_ROWS }>) {
  return <EmbedFrame html={c.html} rows={EMBED_ROWS[c.size ?? "medium"]} />;
}
