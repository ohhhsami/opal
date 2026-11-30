// A page that is a site people are in together, once it is online, is the online one: the same board everyone
// else is on, not a private copy beside it. Anything else is the page as it is in the egg.
import type { Page } from "@egg/schema";
import { useEffect, useState } from "react";
import { get } from "../../api.ts";
import { Site, siteEmbed } from "../Site.tsx";
import { Frame } from "./Frame.tsx";
import { refresh, usePublishing } from "./store.ts";

/** What Share would publish for this page: the page itself when it is a site, its file when it is one file. */
export function shareSource(page: Page): string | null {
  const only = siteEmbed(page);
  if (!only) return null;
  return only.component === "Embed" ? `page:${page.id}` : typeof only.file === "string" ? `file:${only.file}` : null;
}

/** True once the daemon says this can go online: a website, an HTML file, a text file. */
export function useCanShare(source: string | null): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(false);
    if (!source) return;
    let live = true;
    void get<{ ok: boolean }>(`/api/publishable?source=${encodeURIComponent(source)}`).then((r) => { if (live) setOk(r.ok); }).catch(() => undefined);
    return () => { live = false; };
  }, [source]);
  return ok;
}

export function SiteOrLive({ page }: { page: Page }) {
  const online = usePublishing((s) => s.shelf?.mine.find((m) => m.source === `page:${page.id}` && m.together));
  useEffect(() => { void refresh(); }, [page.id]);
  if (!online) return <Site page={page} />;
  return <div className="site egg-surface pub-live" data-egg-panel><Frame id={online.id} title={online.title} /></div>;
}
