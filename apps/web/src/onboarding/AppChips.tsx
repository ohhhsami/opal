// Under setup's apps bullet: the apps Opal's catalog can connect, a few by name and All for the rest
// (plan/48-onboarding.md). One press on an app with a sign-in page opens it; one with a key, or one connected, opens
// the Apps page on it. Names and marks only (E16).
import type { CatalogEntry } from "@egg/schema";
import { useEffect, useState } from "react";
import { get } from "../api.ts";
import { CATEGORY, Mark } from "../views/AppDetail.tsx";
import { useApps } from "../views/useApps.ts";
import "../views/apps.css";

/** The ones shown by name, in this order, when the catalog has them. */
const FIRST = ["notion", "todoist", "github", "linear", "canva", "dropbox", "trello"];

export function AppChips({ onOpen }: { onOpen: (entry?: CatalogEntry) => void }) {
  const apps = useApps();
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  useEffect(() => {
    if (apps.cloud) void get<{ apps: CatalogEntry[] }>("/api/connections/catalog?q=").then((r) => setCatalog(r.apps), () => setCatalog([]));
  }, [apps.cloud]);
  if (!catalog.length) return null;
  const on = new Set(apps.items.map((i) => i.id));
  const shown = FIRST.map((slug) => catalog.find((e) => e.slug === slug)).filter((e): e is CatalogEntry => !!e);
  return (
    <div className="onb-apps" role="group" aria-label="Apps">
      {shown.map((e) => {
        const c = CATEGORY[e.category];
        const busy = apps.busy === `catalog:${e.slug}`;
        return (
          <button key={e.slug} type="button" className="onb-app" data-on={on.has(e.slug) || undefined} data-busy={busy || undefined} disabled={busy}
            onClick={() => (e.kind === "link" && !on.has(e.slug) ? apps.connect(e) : onOpen(e))}>
            <Mark icon={on.has(e.slug) ? "check" : c.icon} tone={on.has(e.slug) ? "green" : c.tone} size={20} />
            {e.name}
          </button>
        );
      })}
      <button type="button" className="onb-app" onClick={() => onOpen()}>All<span className="egg-num">{catalog.length}</span></button>
    </div>
  );
}
