// Media blocks: a picture, a file, a saved link, and the sandboxed embed that is the one free-form surface.
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import type { BlockProps } from "../core/registry.ts";
import { useEgg, useSurface, type EggRecord, type Op } from "../core/runtime.ts";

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

/** The bridge, with the data as it was when the document was built, so the page's own script can read `egg.data` at once. */
const bridge = (data: unknown) => `<script>(()=>{let n=0;const pending=new Map(),listeners=new Set();const egg={data:${JSON.stringify(data ?? {}).replace(/</g, "\\u003c")},ready:null,onData(fn){listeners.add(fn);fn(egg.data);return()=>listeners.delete(fn)},ops(ops){return new Promise((resolve,reject)=>{const id=String(++n);pending.set(id,{resolve,reject});parent.postMessage({type:"egg:ops",id,ops},"*")})}};egg.ready=Promise.resolve(egg.data);addEventListener("message",e=>{if(e.source!==parent||!e.data||typeof e.data!=="object")return;const m=e.data;if(m.type==="egg:data"){egg.data=m.data||{};listeners.forEach(fn=>fn(egg.data))}else if(m.type==="egg:result"){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.ok?p.resolve(m.result):p.reject(new Error(m.error||"Update failed"))}});parent.postMessage({type:"egg:ready"},"*");window.egg=egg})()</script>`;

/** The whole document an embed runs in: the policy first, then the tokens, then the data, then the given HTML. */
/** `scroll` is for a site, an embed that is the whole page: a website scrolls inside itself. A block does not. */
export function embedDocument(html: string, tokens: string, data: unknown = {}, scroll = false): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${EMBED_CSP}">`
    + `<style>:root{${tokens}}*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:${scroll ? "auto" : "hidden"};background:transparent}`
    + `body{font:var(--egg-text)/var(--egg-leading) var(--egg-font);color:var(--egg-ink);-webkit-font-smoothing:antialiased}</style></head><body>${bridge(data)}${html}</body></html>`;
}

/** One-off HTML in a frame with scripts but no origin, no network and a fixed height in rows. */
export function EmbedFrame({ html, rows, title = "Embed", data = {}, collections = [], recordIds = [], onOps, mini = false, scroll = false }: { html: string; rows: number; title?: string; data?: Record<string, unknown>; collections?: string[]; recordIds?: string[]; onOps?: (ops: Op[]) => Promise<void>; mini?: boolean; scroll?: boolean }) {
  const rt = useEgg();
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const frameReady = useRef(false);
  const [tokens, setTokens] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const latest = useRef(data);
  latest.current = data;
  // Built again only when the html or the theme changes; later data arrives by message, so the frame does not reload.
  const doc = useMemo(() => (tokens === null ? null : embedDocument(html, tokens, latest.current, scroll)), [html, tokens, scroll]);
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
      if (message.type === "egg:ready") { frameReady.current = true; send("egg:data", { data }); }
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
      {doc !== null && <iframe ref={frame} title={title} sandbox="allow-scripts" allow="fullscreen" referrerPolicy="no-referrer" srcDoc={doc} />}
    </div>
  );
}

const EMBED_ROWS = { small: 5, medium: 8, large: 12 } as const;

export function Embed({ c }: BlockProps<{ html: string; size?: keyof typeof EMBED_ROWS }>) {
  const rt = useEgg();
  const surface = useSurface();
  const collections = [...new Set([...Object.values(surface.page?.data ?? {}).map((q) => q.collection), ...(surface.collection ? [surface.collection.id] : [])])];
  const recordIds = new Set<string>(surface.record ? [surface.record.id] : []);
  const collect = (value: unknown) => {
    if (Array.isArray(value)) for (const item of value) collect(item);
    else if (value && typeof value === "object") {
      const row = value as Partial<EggRecord>;
      if (typeof row.id === "string" && typeof row.collection === "string") recordIds.add(row.id);
    }
  };
  collect(surface.model.data);
  const onOps = collections.length || recordIds.size ? (ops: Op[]) => rt.ops(ops, "Embedded page") : undefined;
  return <EmbedFrame html={c.html} rows={EMBED_ROWS[c.size ?? "medium"]} title={surface.page?.title ?? "Embed"} data={{ ...surface.model.data, currentRecord: surface.model.record }} collections={collections} recordIds={[...recordIds]} onOps={onOps} mini={surface.address.startsWith("mini:")} scroll={surface.components.get("root")?.component === "Embed"} />;
}
