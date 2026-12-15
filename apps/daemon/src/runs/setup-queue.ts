// Setup can outlive a thread. Keep the original request so the bell can follow it from a prerequisite
// (e.g. sign in to Opal) to the actual app, without ever connecting on the owner's behalf (E9).
import { personalWebsite, siteOf, type SetupRequest } from "@egg/schema";
import type { Services } from "../services.ts";
import { short, type Resolution } from "./setup-app.ts";

export const setupKinds = ["app", "site", "channel", "heartbeat", "cloud", "polish", "computer"] as const;
export type SetupKind = typeof setupKinds[number];
type Pending = { kind: SetupKind; name: string; card: SetupRequest };
const KEY = "setup:pending";

function key(kind: SetupKind, name: string) {
  if (kind === "app" || kind === "site") {
    const site = personalWebsite(name)?.site ?? (kind === "site" && siteOf(name));
    if (site) return "site:" + site;
  }
  return kind + ":" + (["app", "channel", "heartbeat"].includes(kind) ? short(name) : "");
}

function pending(s: Services): Pending[] {
  const saved = s.egg.db.meta(KEY);
  if (saved) return JSON.parse(saved);
  // Older versions only kept the guide in chat. Recover named connections from the current conversation once.
  const recent = new Map<string, Pending>();
  for (const bubble of s.stage.dialogue(s.stage.thread, 80)) {
    const guide = bubble.setupGuide;
    if (guide?.target.kind !== "app" || !guide.target.name) continue;
    const name = guide.target.name;
    const kind = siteOf(name) ? "site" : "app";
    recent.set(key(kind, name), { kind, name, card: { ...guide, title: bubble.text, hatchling: bubble.hatchling ?? "h_first", id: bubble.id } });
  }
  const initial = [...recent.values()].reverse();
  s.egg.db.setMeta(KEY, JSON.stringify(initial));
  return initial;
}

export const waitingSetups = (s: Services) => pending(s).map(p => p.card);

function save(s: Services, list: Pending[]) {
  s.egg.db.setMeta(KEY, JSON.stringify(list));
  s.egg.stream.emit({ type: "setups", setups: list.map(p => p.card) });
}

export function enqueueSetup(s: Services, kind: SetupKind, name: string, card: SetupRequest) {
  const rest = pending(s).filter(p => p.card.id !== card.id && key(p.kind, p.name) !== key(kind, name));
  save(s, [{ kind, name, card }, ...rest]);
}

export function skipSetup(s: Services, id: string) {
  const list = pending(s);
  const rest = list.filter(p => p.card.id !== id);
  if (rest.length !== list.length) save(s, rest);
}

export function finishSetup(s: Services, kind: SetupKind, name: string) {
  const found = pending(s).find(p => key(p.kind, p.name) === key(kind, name));
  if (found) skipSetup(s, found.card.id);
}

export async function refreshPending(s: Services, resolve: (s: Services, kind: SetupKind, name: string) => Promise<Resolution>) {
  const changes = new Map<string, SetupRequest | null>();
  const mark = s.reach.mark;
  for (const { kind, name, card } of pending(s)) {
    const result = await resolve(s, kind, name).catch(() => null);
    if (!result || typeof result === "string") continue;
    changes.set(card.id, "ready" in result ? null : { ...card, ...result });
  }
  if (!changes.size || mark !== s.reach.mark) return;
  // A newer request or a dismissal wins over a slow status check.
  const current = pending(s);
  const next = current.flatMap(p => {
    const card = changes.get(p.card.id);
    return card === null ? [] : [{ ...p, card: card ?? p.card }];
  });
  if (JSON.stringify(next) !== JSON.stringify(current)) save(s, next);
}
