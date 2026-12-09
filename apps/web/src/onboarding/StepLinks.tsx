// Step three of setup: what Opal is connected to, if anything (plan/48-onboarding.md). A cloud of the owner's own,
// for helpers' cloud computers, comes first: a chat app paired before it has to be paired again after. Chat apps
// and apps need none, like Everyone and publishing: they are on the shared worker (plan/50-shared-reach.md). The
// card does. Each line says why it is worth having; the card's also says which card. A line's button opens the row
// from Settings in a pop-up; apps open the Apps page itself (plan/58-connections.md), and the catalog's apps are
// listed under their bullet to press there. The workspace is made here, unasked, because connections belong to one. All of it can
// be skipped. When one of them becomes connected here, Opal acts it out in the scene, once, with the owner there to see.
import type { CatalogEntry } from "@egg/schema";
import type { Act } from "@egg/shell/genesis";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { get, post } from "../api.ts";
import type { Status } from "../App.tsx";
import { toast } from "../state.ts";
import { connect } from "../sync.ts";
import { AppsPage } from "../views/AppsPage.tsx";
import { Channels } from "../views/Channels.tsx";
import { Wallet } from "../views/Wallet.tsx";
import { anyConnected } from "../views/useApps.ts";
import { CARD_RULE } from "../views/WalletForm.tsx";
import { AppChips } from "./AppChips.tsx";
import { Bullet } from "./Bullet.tsx";
import type { GlyphName } from "./glyphs.ts";
import { useWhenHere } from "./here.ts";
import { Popup } from "./Popup.tsx";
import type { StepProps } from "./state.ts";

/** Each connection: its sign, its sentence, why it is worth having, and what to take care over. */
export const LINKS = {
  cloud: { glyph: "cloud", text: "Give helpers cloud computers, on your own Cloudflare.", why: "They work while your Mac sleeps, and what they do there is yours." },
  chat: { glyph: "chat", text: "Pair a chat app.", why: "Talk to Opal from your phone." },
  apps: { glyph: "apps", text: "Connect your apps.", why: "Opal reads them and acts there." },
  card: { glyph: "card", text: "Add a card to pay with.", why: "Helpers ask you before every payment.", warn: CARD_RULE },
} satisfies Record<string, { glyph: GlyphName; text: string; why: string; warn?: string }>;

/** What Opal acts out when each is connected: a clock for all day and night, chat apps and apps joined to this Mac, a card paying. */
export const SHOWS = { cloud: "clock", chat: "chat", apps: "apps", card: "buy" } satisfies Record<keyof typeof LINKS, Act>;
const ALL = ["cloud", "chat", "apps", "card"] as const;

type What = "chat" | "apps" | "card";
const TITLES: Record<Exclude<What, "apps">, string> = { chat: "Chat app", card: "Card" };
type Linked = Record<What, boolean>;
/** What the card says while there is no cloud to hold it. */
export const FIRST = "Cloud computers first";

export function StepLinks({ status, onStatus, report, show }: StepProps) {
  const [home, setHome] = useState(!!status.egg);
  const [open, setOpen] = useState<What | null>(null);
  const [pick, setPick] = useState<CatalogEntry | undefined>();
  const [linked, setLinked] = useState<Linked>({ chat: false, apps: false, card: false });
  const [looked, setLooked] = useState(false);
  const cloud = status.keys.cloud;
  const setup = status.cloudSetup ?? { status: "idle", step: "", detail: "" };
  const running = setup.status === "running";

  useEffect(() => {
    if (home) return;
    void post<Status>("/api/onboarding/workspace").then(async (s) => { await connect(); onStatus(s); setHome(true); }, (e: Error) => toast(e.message));
  }, [home, onStatus]);

  // The cloud sets itself up on the daemon; how it is going is asked for until it ends.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void get<Status>("/api/status").then(onStatus, () => undefined), 1500);
    return () => clearInterval(t);
  }, [running, onStatus]);

  // What is paired and signed in to is looked for, and again as a pop-up opens or shuts. The card only with a cloud to hold it.
  useEffect(() => {
    if (!home) return;
    const look = () => void Promise.all([
      get<{ channels: { paired: boolean }[] }>("/api/channels").then((r) => r.channels.some((c) => c.paired), () => false),
      anyConnected(),
      cloud ? get<{ cards?: unknown[] }>("/api/wallet").then((r) => !!r.cards?.length, () => false) : false,
    ]).then(([chat, apps, card]) => { setLinked({ chat, apps, card }); setLooked(true); });
    look();
    const t = setInterval(look, 3000);
    return () => clearInterval(t);
  }, [cloud, home, open]);

  // What becomes connected while this step is up is acted out, not what was there already, not under a pop-up, and
  // not while the owner is away: one paired from a phone or signed in to in another window waits for them.
  const had = useRef<Record<(typeof ALL)[number], boolean>>({ cloud, chat: true, apps: true, card: true });
  const due = useRef<Act[]>([]);
  const clear = useRef(true);
  clear.current = open === null;
  const play = useWhenHere(() => { if (clear.current) for (const what of due.current.splice(0)) show(what); });
  useEffect(() => {
    const has = { cloud, ...linked };
    for (const what of ALL) if (has[what] && !had.current[what]) due.current.push(SHOWS[what]);
    had.current = looked ? has : { ...had.current, cloud };
    play();
  }, [cloud, linked, looked, open, play]);

  const count = (cloud ? 1 : 0) + (linked.chat ? 1 : 0) + (linked.apps ? 1 : 0) + (linked.card ? 1 : 0);
  useEffect(() => report(count / 4), [count, report]);

  const row = (what: What) => {
    // Only the card needs the cloud. Blocked, it names what comes first in the first bullet's own words, where its button would be.
    const can = cloud || what !== "card";
    return {
      ...LINKS[what],
      state: linked[what] ? "done" as const : can ? "active" as const : "idle" as const,
      wait: can ? null : FIRST,
      action: !can || !home ? null : linked[what] ? "Change" : "Open",
      onAction: () => { setPick(undefined); setOpen(what); },
    };
  };
  const shut = useCallback(() => setOpen(null), []);
  return (
    <>
      <ul className="onb-bullets">
        <Bullet {...LINKS.cloud} state={cloud ? "done" : setup.status === "failed" ? "failed" : "active"} busy={running}
          note={running ? setup.step || "Starting" : setup.status === "failed" ? setup.detail || "It did not work" : null}
          action={cloud || !home ? null : setup.status === "failed" ? "Try again" : "Set up"}
          onAction={() => void post<Status>("/api/cloud/setup").then(onStatus, (e: Error) => toast(e.message))} />
        <Bullet {...row("chat")} />
        {/* The apps it can connect, there to press. Made again when the Apps page shuts, so what was connected there shows. */}
        <Bullet {...row("apps")}>{home && open === null && <AppChips onOpen={(e) => { setPick(e); setOpen("apps"); }} />}</Bullet>
        <Bullet {...row("card")} />
      </ul>
      {/* The Apps page is full screen of its own: beside the setup sheet, as the pop-up is, since the sheet is moved and blurred. */}
      {open === "apps" && createPortal(<AppsPage onClose={shut} start={pick} />, document.querySelector(".onb") ?? document.body)}
      {open && open !== "apps" && (cloud || open !== "card") && (
        <Popup title={TITLES[open]} onClose={shut}>
          {open === "chat" ? <Channels /> : <Wallet adding={!linked.card} onDone={shut} />}
        </Popup>
      )}
    </>
  );
}
