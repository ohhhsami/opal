// Settings, Apps: how many apps and sites are connected, and the way into the Apps page (plan/58-connections.md),
// where they are added and looked after. Labels and data only (E16).
import { go } from "../state.ts";
import { Link } from "./Settings.tsx";
import { useApps } from "./useApps.ts";

export function Apps() {
  const apps = useApps();
  const count = apps.items.length + (apps.keyed ? 1 : 0);
  const again = apps.items.filter((i) => i.again).length;
  const state = !apps.status ? "" : !apps.cloud ? "Set up the cloud first" : apps.logins?.open ? `Signing in to ${apps.logins.open}` : again ? "Sign in again" : count === 1 ? "1 app" : count ? `${count} apps` : "None";
  return <Link icon="layout-grid" label="Apps" state={state} ok={again ? false : count ? true : null} action={apps.cloud ? "Open" : undefined} onAction={() => go({ overlay: "apps" })} />;
}
