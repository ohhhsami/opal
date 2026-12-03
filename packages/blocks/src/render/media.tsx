// Media blocks: a picture, a file, a saved link, and the sandboxed embed that is the one free-form surface.
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import { embedBridge, type SeenPage, SITES_HOST } from "@egg/schema";
import type { BlockProps } from "../core/registry.ts";
import { useRevealed } from "../core/reveal.ts";
import { useEgg, useSurface, type EggRecord, type Op } from "../core/runtime.ts";
import { FilePreview } from "./preview/FilePreview.tsx";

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

const PREVIEW_ROWS = { small: 5, medium: 8, large: 12 } as const;

export function FileBlock({ c }: BlockProps<{ file: string; label?: string; size?: keyof typeof PREVIEW_ROWS }>) {
  const rt = useEgg();
  const s = useSurface();
  const label = c.label ?? c.file;
  // With a size, or alone on its page, the file is shown as what it is: its pages, its sheets, its slides, playing.
  const whole = s.components.get("root")?.component === "File";
  if (c.file && (c.size || whole)) return <FilePreview file={c.file} rows={PREVIEW_ROWS[c.size ?? "large"]} title={c.label} />;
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

/** Anything a website uses: fonts, images, libraries and calls from anywhere. The frame's sandbox (no origin) keeps it
 * away from the app's page, and the daemon refuses its calls, so Egg data reaches it only through the bridge. */
export const EMBED_CSP = "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'";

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

const bridge = (data: unknown) => embedBridge(data ?? {});

/** The whole document an embed runs in: the policy, the tokens and the data, then the given HTML. A whole document
 * keeps its own head and body: Egg adds to its head and imposes no styles. */
/** `scroll` is for a site, an embed that is the whole page: a website scrolls inside itself. A block does not. */
export function embedDocument(html: string, tokens: string, data: unknown = {}, scroll = false): string {
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${EMBED_CSP}">`;
  if (/<html[\s>]/i.test(html)) {
    const prelude = `${head}<style>:root{${tokens}}</style>${bridge(data)}`;
    return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + prelude) : html.replace(/<html[^>]*>/i, (m) => `${m}<head>${prelude}</head>`);
  }
  return `<!doctype html><html><head>${head}`
    + `<style>:root{${tokens}}*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:${scroll ? "auto" : "hidden"};background:transparent}`
    + `body{font:var(--egg-text)/var(--egg-leading) var(--egg-font);color:var(--egg-ink);-webkit-font-smoothing:antialiased}</style></head><body>${bridge(data)}${html}</body></html>`;
}

/** A website keeps its own origin (sites.localhost), so it loads its own files; it is still apart from the app. */
const SITE_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads";

/** HTML in a frame with scripts and the network, at a fixed height in rows: inline with no origin, or a website at `src`. */
export function EmbedFrame({ html, rows, title = "Embed", data = {}, collections = [], recordIds = [], onOps, mini = false, scroll = false, src, onSeen, find }: { html: string; rows: number; title?: string; data?: Record<string, unknown>; collections?: string[]; recordIds?: string[]; onOps?: (ops: Op[]) => Promise<void>; mini?: boolean; scroll?: boolean; src?: string; /** What the page says is written on it, each time that changes. */ onSeen?: (said: SeenPage) => void; /** Words to bring into view and mark, asked `n` times. */ find?: { texts: string[]; n: number } }) {
  const rt = useEgg();
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const frameReady = useRef(false);
  const [tokens, setTokens] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const latest = useRef(data);
  latest.current = data;
  const seen = useRef(onSeen);
  seen.current = onSeen;
  const finding = useRef(find);
  finding.current = find;
  // Asked again while the frame is already up: it is told at once. A frame still loading is told when it is ready.
  useEffect(() => { if (find && frameReady.current) frame.current?.contentWindow?.postMessage({ type: "egg:find", texts: find.texts }, "*"); }, [find?.n]);
  // Built again only when the html or the theme changes; later data arrives by message, so the frame does not reload.
  const doc = useMemo(() => (tokens === null || src ? null : embedDocument(html, tokens, latest.current, scroll)), [html, tokens, scroll, src]);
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
  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  useEffect(() => {
    const send = (type: string, payload: Record<string, unknown> = {}) => frame.current?.contentWindow?.postMessage({ type, ...payload }, "*");
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || !event.data || typeof event.data !== "object") return;
      const message = event.data as { type?: unknown; id?: unknown; ops?: unknown };
      if (message.type === "egg:ready") { frameReady.current = true; send("egg:data", { data }); send("egg:home"); if (finding.current) send("egg:find", { texts: finding.current.texts }); }
      // Egg's own keys reach it from inside the frame too.
      if (message.type === "egg:key") window.dispatchEvent(new CustomEvent("egg:key", { detail: String((message as { key?: unknown }).key ?? "") }));
      if (message.type === "egg:content") { const said = message as Partial<SeenPage>; seen.current?.({ file: String(said.file ?? ""), title: String(said.title ?? ""), heads: Array.isArray(said.heads) ? said.heads.map(String) : [], text: String(said.text ?? "") }); }
      if (message.type !== "egg:ops") return;
      const id = typeof message.id === "string" ? message.id.slice(0, 100) : "";
      const list = Array.isArray(message.ops) ? message.ops : [];
      void (async () => {
        try {
          if (!onOps || !id || list.length < 1 || list.length > 100) throw new Error("No database access is available here");
          const allowed = new Set(collections);
          const records = new Set(recordIds);
          const ops = list as Op[];
          for (const op of ops) {
            if (op.op === "record.create") { if (!allowed.has(op.collection)) throw new Error("This embed cannot change that collection"); }
            else if (op.op === "record.update" || op.op === "record.delete") { if (!records.has(op.id)) throw new Error("This embed can only change records shown on its page"); }
            else if (op.op === "link.set") { if (!records.has(op.from) || op.to.some((to) => !records.has(to))) throw new Error("This embed can only link records shown on its page"); }
            else throw new Error("This change is not available in an embed");
          }
          await onOps(ops);
          send("egg:result", { id, ok: true });
        } catch (error) { send("egg:result", { id, ok: false, error: error instanceof Error ? error.message : "Update failed" }); }
      })();
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [data, collections, recordIds, onOps]);
  useEffect(() => { if (frameReady.current) frame.current?.contentWindow?.postMessage({ type: "egg:data", data }, "*"); }, [data]);
  const toggle = async () => {
    const el = box.current;
    if (!el) return;
    if (document.fullscreenElement === el) { await document.exitFullscreen(); return; }
    try { await el.requestFullscreen(); } catch { rt.toast("Full screen unavailable"); }
  };
  return (
    <div ref={box} className="egg-embed" style={rowsHigh(rows)} data-full={full || undefined}>
      {!mini && <button type="button" className="egg-icon-button egg-embed-full" aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} onClick={() => void toggle()}><Icon name={full ? "full-screen-exit" : "full-screen"} size={15} /></button>}
      {full && <div className="egg-embed-head"><span>{title}</span><button type="button" className="egg-icon-button" aria-label="Exit full screen" onClick={() => void toggle()}><Icon name="x" size={15} /></button></div>}
      {src && <iframe ref={frame} title={title} sandbox={SITE_SANDBOX} allow="fullscreen; clipboard-write" referrerPolicy="no-referrer" src={src} />}
      {!src && doc !== null && <iframe ref={frame} title={title} sandbox="allow-scripts" allow="fullscreen" referrerPolicy="no-referrer" srcDoc={doc} />}
    </div>
  );
}

const EMBED_ROWS = { small: 5, medium: 8, large: 12 } as const;

/** Every record in a page's data: rows in query results, at any depth. An embed may change only these. */
export function recordIdsIn(value: unknown, into: Iterable<string> = []): Set<string> {
  const ids = new Set<string>(into);
  const collect = (v: unknown) => {
    if (Array.isArray(v)) for (const item of v) collect(item);
    else if (v && typeof v === "object") {
      const row = v as Partial<EggRecord>;
      // A record counts; anything else (a query result's {kind, rows}) is looked inside.
      if (typeof row.id === "string" && typeof row.collection === "string") ids.add(row.id);
      else for (const inner of Object.values(v)) collect(inner);
    }
  };
  collect(value);
  return ids;
}

/** A site's files, as the daemon serves them, from the sites origin on this machine. */
export const siteBase = (site: string) => `${location.protocol}//${SITES_HOST}${location.port ? `:${location.port}` : ""}/api/site/${encodeURIComponent(site)}/`;

/** Counts definition commits, so a website reloads when its files may have changed. */
function useVersion(definition: unknown): number {
  const [v, setV] = useState(0);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setV((x) => x + 1); }, [definition]);
  return v;
}

export function Embed({ c }: BlockProps<{ html?: string; site?: string; size?: keyof typeof EMBED_ROWS }>) {
  const rt = useEgg();
  const surface = useSurface();
  const version = useVersion(rt.definition);
  const collections = [...new Set([...Object.values(surface.page?.data ?? {}).map((q) => q.collection), ...(surface.collection ? [surface.collection.id] : [])])];
  const recordIds = recordIdsIn(surface.model.data, surface.record ? [surface.record.id] : []);
  const onOps = collections.length || recordIds.size ? (ops: Op[]) => rt.ops(ops, "Embedded page") : undefined;
  // Search may ask for one page of the website, and for words on it. Alone on its page, the embed is the root.
  const asked = useRevealed();
  const mine = asked && (asked.block === c.id || c.id === "root") ? asked : null;
  const [file, setFile] = useState("index.html");
  useEffect(() => { if (mine?.file && /^[A-Za-z0-9_.\-/]+$/.test(mine.file)) setFile(mine.file); }, [mine?.n]);
  const mini = surface.address.startsWith("mini:");
  const page = surface.page && surface.address === `page:${surface.page.id}` && !mini ? surface.page.id : null;
  const onSeen = page && rt.seen ? (said: SeenPage) => rt.seen?.({ page, block: c.id }, said) : undefined;
  return <EmbedFrame onSeen={onSeen} find={mine?.find?.length ? { texts: mine.find, n: mine.n } : undefined} html={c.html ?? ""} src={c.site ? `${siteBase(c.site)}${file}?v=${version}` : undefined} rows={EMBED_ROWS[c.size ?? "medium"]} title={surface.page?.title ?? "Embed"} data={{ ...surface.model.data, currentRecord: surface.model.record }} collections={collections} recordIds={[...recordIds]} onOps={onOps} mini={surface.address.startsWith("mini:")} scroll={surface.components.get("root")?.component === "Embed"} />;
}
