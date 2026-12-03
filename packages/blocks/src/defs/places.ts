// Every place on a surface that says something: a tab, a section, a slide, a heading, a paragraph, a point.
// Read from the block schemas, so a new block is found by search the day it is defined (plan/02-data-model.md).
import type { Component } from "@egg/schema";
import { blockOf } from "./define.ts";
import type { Prop } from "./props.ts";

export type BlockPlace = {
  /** The component to show: for a tab or a fold, the child it holds. */
  block: string;
  component: string;
  /** What it is called, or how it begins. */
  title: string;
  /** Its body text beyond the title. */
  text: string;
  /** The tabs, folds, sections and slides it sits inside, outermost first. */
  trail: string[];
  /** A way to somewhere (a tab, a fold, a section, a slide), not content. */
  nav: boolean;
  /** An embed's own HTML, a website's folder, a file's id: read by whoever keeps the index. */
  html?: string;
  site?: string;
  file?: string;
};

const SKIP_ROLES = new Set(["placeholder", "empty"]);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** Rich text is kept as light markdown: its marks are not words. */
const plain = (s: string) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[#>\-*+\s]+/gm, "").replace(/[*_`~]{1,3}/g, "").replace(/\s+/g, " ").trim();
const begin = (s: string) => (s.length <= 64 ? s : `${s.slice(0, s.lastIndexOf(" ", 60) > 24 ? s.lastIndexOf(" ", 60) : 60)}…`);

/** Text in raw props, which carry no word budget and so no text role. */
const RAW: Record<string, (c: Component) => string> = {
  Code: (c) => str(c.code),
  Sheet: (c) => (c.cells && typeof c.cells === "object" ? Object.values(c.cells as Record<string, unknown>).map(str).filter((v) => v && !v.startsWith("=")).join(" · ") : ""),
  Diagram: (c) => str(c.mermaid).replace(/[-=.]+>|[[\](){}|;]/g, " ").replace(/\s+/g, " "),
  Bookmark: (c) => str(c.url),
};

export function placesOf(components: Component[]): BlockPlace[] {
  const byId = new Map(components.map((c) => [c.id, c]));
  const out: BlockPlace[] = [];
  const seen = new Set<string>();

  const walk = (id: string, trail: string[]) => {
    const c = byId.get(id);
    if (!c || seen.has(id)) return;
    seen.add(id);
    const props: Record<string, Prop> = blockOf(c.component)?.props ?? {};
    let head = "";
    const body: string[] = [];
    const inside: { id: string; under?: string }[] = [];
    for (const [key, p] of Object.entries(props)) {
      const v = c[key];
      const m = p.meta;
      if (m.kind === "text" && !SKIP_ROLES.has(m.role)) {
        const t = m.rich ? plain(str(v)) : str(v);
        if (!t) continue;
        if (m.role === "body") body.push(t); else if (!head) head = t; else body.push(t);
      } else if (m.kind === "children" && Array.isArray(v)) {
        for (const child of v) inside.push({ id: String(child) });
      } else if (m.kind === "child" && typeof v === "string") {
        inside.push({ id: v });
      } else if (m.kind === "items" && Array.isArray(v)) {
        for (const item of v as Record<string, unknown>[]) {
          const texts = Object.entries(m.shape).filter(([, s]) => s.meta.kind === "text").map(([k]) => str(item[k])).filter(Boolean);
          const child = Object.entries(m.shape).find(([, s]) => s.meta.kind === "child")?.[0];
          if (child && typeof item[child] === "string") {
            // A tab or a fold: the label is a way in, and what it holds sits under it.
            const label = texts[0] ?? "";
            if (label) out.push({ block: item[child] as string, component: c.component, title: label, text: "", trail, nav: true });
            inside.push({ id: item[child] as string, under: label });
          } else if (texts.length > 1) {
            // A point or a fact has a name of its own: it is found by it, at the block that lists it.
            out.push({ block: c.id, component: c.component, title: texts[0]!, text: texts.slice(1).join(" · "), trail, nav: false });
          } else if (texts.length) body.push(texts[0]!);
        }
      }
    }
    const raw = RAW[c.component]?.(c);
    if (raw) body.push(raw);
    const holds = inside.length > 0;
    const text = body.join(" · ");
    const extra = c.component === "Embed" ? { html: str(c.html) || undefined, site: str(c.site) || undefined } : c.component === "File" ? { file: str(c.file) || undefined } : {};
    if (head || text || extra.html || extra.site || extra.file) out.push({ block: c.id, component: c.component, title: head || begin(text), text: head ? text : text.length > 64 ? text : "", trail, nav: holds && !!head, ...extra });
    // What a titled container holds sits under its title; a tab's content under the tab's label.
    for (const next of inside) walk(next.id, next.under ? [...trail, next.under] : head ? [...trail, head] : trail);
  };

  walk("root", []);
  return out;
}

/** The chain of components from the root down to one, so what hides it (a tab, a fold) can open. */
export function pathTo(components: Iterable<Component>, target: string): string[] {
  const parent = new Map<string, string>();
  for (const c of components) {
    const kids: unknown[] = [];
    for (const v of Object.values(c)) {
      if (typeof v === "string") continue;
      if (Array.isArray(v)) for (const item of v) { if (typeof item === "string") kids.push(item); else if (item && typeof item === "object" && typeof (item as { child?: unknown }).child === "string") kids.push((item as { child: string }).child); }
    }
    for (const key of ["child", "left", "right"]) if (typeof c[key] === "string") kids.push(c[key]);
    for (const k of kids) if (typeof k === "string" && k !== c.id && !parent.has(k)) parent.set(k, c.id);
  }
  const path = [target];
  for (let at = parent.get(target), n = 0; at && n < 64; at = parent.get(at), n++) path.unshift(at);
  return path;
}
