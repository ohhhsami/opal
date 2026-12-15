// One app up close on the Apps page (plan/58-connections.md): how it is connected and what can be done with it, or
// how to connect it: a sign-in, or a key with where to get it. Labels and data only (E16).
import { Icon } from "@egg/blocks";
import type { CatalogEntry, Category } from "@egg/schema";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SignIn } from "./published/Account.tsx";
import type { PersonalApp } from "./personal-apps.ts";
import type { Apps, Item } from "./useApps.ts";

export type Picked =
  | { kind: "item"; item: Item; replacement?: CatalogEntry }
  | { kind: "entry"; entry: CatalogEntry }
  | { kind: "personal"; app: PersonalApp }
  | { kind: "website"; site: string };

export const CATEGORY: Record<Category, { label: string; icon: string; tone: string }> = {
  work: { label: "Work", icon: "briefcase", tone: "blue" },
  notes: { label: "Notes", icon: "notebook", tone: "amber" },
  code: { label: "Code", icon: "code", tone: "violet" },
  design: { label: "Design", icon: "pen", tone: "violet" },
  sales: { label: "Sales", icon: "users", tone: "green" },
  money: { label: "Money", icon: "credit-card", tone: "green" },
  mail: { label: "Mail", icon: "mail", tone: "red" },
  files: { label: "Files", icon: "folder", tone: "blue" },
  other: { label: "Other", icon: "server", tone: "neutral" },
};

/** The square at the head of a tile: the app's logo, or its category's mark. */
export function Mark({ logo, icon, tone, size = 36 }: { logo?: string | null; icon: string; tone: string; size?: number }) {
  return (
    <span className="apps-mark" data-tone={tone} style={{ width: size, height: size }}>
      {logo ? <img src={logo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Icon name={icon} size={Math.round(size * 0.46)} />}
    </span>
  );
}

/** The same high-contrast tick on the card, setup shortcut and dialog (E16). */
export function ConnectedTick() {
  return <span role="img" aria-label="Connected" className="apps-tick"><Icon name="check" filled /></span>;
}

type Field = { id: string; label: string; secret: boolean };

export function AppDetail({ picked, apps, onClose }: { picked: Picked; apps: Apps; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  const [fields, setFields] = useState<Record<string, string>>({});
  const { busy } = apps;
  const site = picked.kind === "website" ? picked.site : picked.kind === "personal" ? picked.app.site
    : picked.kind === "item" && picked.item.key.startsWith("site:") ? picked.item.id : undefined;
  const signingIn = !!site && apps.logins?.open === site;
  const [started, setStarted] = useState(false);
  useLayoutEffect(() => {
    if (signingIn) setStarted(true);
    // Replacing the sign-in buttons can leave focus on the page under the dialog.
    const panel = dialog.current!;
    if (!panel.contains(document.activeElement)) panel.focus();
  }, [signingIn, busy, picked.kind]);
  const failed = (started && apps.logins?.failed) || apps.actionError || (signingIn && apps.loginError);
  const button = (label: string, which: string, run: () => void, tone?: string) => (
    <button type="button" className="egg-button" data-tone={tone} data-busy={busy === which || undefined} disabled={!!busy} onClick={run}>{label}</button>
  );
  const form = (of: CatalogEntry, list: Field[], get: string) => {
    const filled = list.every((f) => (fields[f.id] ?? "").trim());
    return (
      <form className="apps-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (filled) apps.putKey(of, fields, () => setFields({})); }}>
        {list.map((f, i) => (
          <label key={f.id}>
            <span>{f.label}</span>
            <input className="well" type={f.secret ? "password" : "text"} spellCheck={false} autoFocus={i === 0} value={fields[f.id] ?? ""} onChange={(e) => setFields({ ...fields, [f.id]: e.target.value })} />
          </label>
        ))}
        <span className="apps-actions">
          <a className="egg-button" href={get} target="_blank" rel="noreferrer">Get it<Icon name="open" size={12} /></a>
          <button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "form" || undefined} disabled={!filled || !!busy}>Connect</button>
        </span>
      </form>
    );
  };

  let head: { name: string; how: string; bad?: boolean; logo?: string | null; icon: string; tone: string };
  let body: ReactNode;
  if (picked.kind === "item") {
    const { item } = picked;
    head = { name: item.name, how: item.again ? "Sign in again" : item.how, bad: item.again, logo: item.logo, icon: item.icon, tone: item.tone ?? "blue" };
    const entry = picked.replacement;
    body = (
      <>
      {entry && form(entry, (entry.fields ?? []).map(f => ({ id: f.id, label: f.label, secret: true })), entry.fields?.find(f => f.hint)?.hint ?? "#")}
      <span className="apps-actions">
        {item.renew && button(item.again ? "Sign in again" : "Update sign-in", item.key.startsWith("site:") ? item.key : `renew:${item.id}`, item.renew, item.again ? "accent" : undefined)}
        {item.remove && button("Remove", `remove:${item.key}`, () => apps.remove(item, onClose), "red")}
        {!item.again && button("Done", "done", onClose, "accent")}
      </span>
      </>
    );
  } else if (picked.kind === "entry") {
    const { entry } = picked;
    const c = CATEGORY[entry.category];
    head = { name: entry.name, how: entry.kind === "key" ? "Key" : "Sign in", icon: c.icon, tone: c.tone };
    body = entry.kind === "key"
      ? form(entry, (entry.fields ?? []).map((f) => ({ id: f.id, label: f.label, secret: true })), entry.fields?.find((f) => f.hint)?.hint ?? "#")
      : <span className="apps-actions">{button("Connect", `catalog:${entry.slug}`, () => apps.connect(entry), "accent")}</span>;
  } else {
    const app = picked.kind === "personal" ? picked.app : null;
    const site = picked.kind === "website" ? picked.site : picked.app.site;
    head = { name: app?.name ?? site, how: "Website", icon: app?.icon ?? "globe", tone: app?.tone ?? "blue" };
    body = apps.logins?.cloud ? (
      <>
        <p className="apps-empty">Sign in at {site} in Opal’s browser, then return here.</p>
        <p className="apps-empty">{apps.own ? "Helpers can use this sign-in automatically." : "Helpers can use this sign-in automatically on Opal’s shared cloud."}</p>
        <span className="apps-actions">{button("Sign in", `site:${site}`, () => apps.signIn(site), "accent")}</span>
      </>
    ) : apps.logins && apps.cloud ? (
      <><p className="apps-empty">Sign in to Opal first.</p><span className="apps-actions"><SignIn /></span></>
    ) : <p className="apps-empty">{apps.loginError || (apps.logins ? "Opal’s cloud is unavailable." : "Loading…")}</p>;
  }

  if (signingIn && site) {
    head.how = head.name === site ? "Signing in" : site;
    body = (
      <span className="apps-actions apps-confirm">
        {button("Cancel", "cancel", apps.cancelSite)}
        <span className="apps-save">
          <span className="apps-empty">I’ve already signed in</span>
          {button(busy === "save" ? "Saving…" : "Save my sign in", "save", apps.saveSite, "accent")}
        </span>
      </span>
    );
  }
  const connected = !signingIn && !failed && picked.kind === "item" && !picked.item.again;
  const locked = signingIn || !!busy;
  return (
    <dialog ref={dialog} className="apps-detail" aria-label={head.name} closedby={locked ? "none" : "any"}
      onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); if (!locked) onClose(); }}>
      <header className="apps-detail-head">
        {connected ? <ConnectedTick /> : <Mark logo={head.logo} icon={head.icon} tone={head.tone} size={44} />}
        <span className="apps-detail-what">
          <span className="apps-detail-name">{head.name}</span>
          <span className="apps-detail-how" role="status" data-bad={head.bad || undefined}>{head.how}</span>
        </span>
        {!locked && !connected && <button type="button" className="egg-icon-button" aria-label="Close" onClick={onClose}><Icon name="x" size={14} /></button>}
      </header>
      {failed && <p className="apps-error" role="alert">{failed}</p>}
      {body}
    </dialog>
  );
}
