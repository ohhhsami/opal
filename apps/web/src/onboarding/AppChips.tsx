// Under setup's apps bullet: common personal apps, a few from Opal's catalog and All for the rest
// (plan/48-onboarding.md). One press on an app with a sign-in page opens it; one with a key, or one connected, opens
// the Apps page on it. Connected apps keep their marks and show their status (E16).
import type { CatalogEntry } from "@egg/schema";
import { useEffect, useState } from "react";
import { get } from "../api.ts";
import { CATEGORY, ConnectedTick, Mark, type Picked } from "../views/AppDetail.tsx";
import { PERSONAL_APPS } from "../views/personal-apps.ts";
import { useApps } from "../views/useApps.ts";
import "../views/apps.css";

/** The ones shown by name, in this order, when the catalog has them. */
const FIRST = ["notion", "todoist", "dropbox"];

export function AppChips({ onOpen }: { onOpen: (picked?: Picked) => void }) {
  const apps = useApps();
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  useEffect(() => {
    if (apps.cloud) void get<{ apps: CatalogEntry[] }>("/api/connections/catalog?q=").then((r) => setCatalog(r.apps), () => setCatalog([]));
  }, [apps.cloud]);
  const on = new Set(apps.items.filter((i) => !i.again).map((i) => i.id));
  const shown = FIRST.map((slug) => catalog.find((e) => e.slug === slug)).filter((e): e is CatalogEntry => !!e);
  return (
    <div className="onb-apps" role="group" aria-label="Apps">
      {PERSONAL_APPS.map((app) => (
        <button key={app.site} type="button" className="onb-app" data-connected={on.has(app.site) || undefined}
          onClick={() => onOpen({ kind: "personal", app })}>
          <Mark icon={app.icon} tone={app.tone} size={20} />
          {app.name}{on.has(app.site) && <ConnectedTick />}
        </button>
      ))}
      {shown.map((e) => {
        const c = CATEGORY[e.category];
        const busy = apps.busy === `catalog:${e.slug}`;
        return (
          <button key={e.slug} type="button" className="onb-app" data-connected={on.has(e.slug) || undefined} data-busy={busy || undefined} disabled={busy}
            onClick={() => (e.kind === "link" && !apps.items.some((i) => i.id === e.slug) ? apps.connect(e) : onOpen({ kind: "entry", entry: e }))}>
            <Mark icon={c.icon} tone={c.tone} size={20} />
            {e.name}{on.has(e.slug) && <ConnectedTick />}
          </button>
        );
      })}
      <button type="button" className="onb-app" onClick={() => onOpen()}>All</button>
    </div>
  );
}
