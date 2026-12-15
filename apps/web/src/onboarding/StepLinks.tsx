// Optional Opal sign-in, chat, apps and payments together in Connections.
import type { Act } from "@egg/shell/genesis";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { get, post } from "../api.ts";
import type { Status } from "../App.tsx";
import { toast } from "../state.ts";
import { connect } from "../sync.ts";
import type { Picked } from "../views/AppDetail.tsx";
import { AppsPage } from "../views/AppsPage.tsx";
import { Channels } from "../views/Channels.tsx";
import { Wallet } from "../views/Wallet.tsx";
import { anyConnected } from "../views/useApps.ts";
import { CARD_RULE } from "../views/WalletForm.tsx";
import { AccountBullet } from "./AccountBullet.tsx";
import { AppChips } from "./AppChips.tsx";
import { Bullet } from "./Bullet.tsx";
import type { GlyphName } from "./glyphs.ts";
import { useWhenHere } from "./here.ts";
import { Popup } from "./Popup.tsx";
import type { StepProps } from "./state.ts";

/** Each connection: its sign, its sentence, why it is worth having, and what to take care over. */
export const LINKS = {
  cloud: { glyph: "person", text: "Sign in to Opal.", why: "Give helpers their own computers and publish online." },
  chat: { glyph: "chat", text: "Pair a chat app.", why: "Talk to Opal from your phone." },
  apps: { glyph: "apps", text: "Connect your apps.", why: "Opal reads them and acts there." },
  card: { glyph: "card", text: "Add a card.", info: { label: "Card information", text: `Helpers ask you before every payment. ${CARD_RULE}` } },
} satisfies Record<string, { glyph: GlyphName; text: string; why?: string; info?: { label: string; text: string } }>;

/** What Opal acts out when each is connected: a clock for all day and night, chat apps and apps joined to this Mac, a card paying. */
export const SHOWS = { cloud: "clock", chat: "chat", apps: "apps", card: "buy" } satisfies Record<keyof typeof LINKS, Act>;
const ALL = ["cloud", "chat", "apps", "card"] as const;

type What = "chat" | "apps" | "card";
const TITLES: Record<Exclude<What, "apps">, string> = { chat: "Chat app", card: "Card" };
type Linked = Record<What, boolean>;
/** What the card says while there is no cloud to hold it. */
export const FIRST = "Personal cloud needed";

export function StepLinks({ status, onStatus, report, show }: StepProps) {
  const [home, setHome] = useState(!!status.egg);
  const [open, setOpen] = useState<What | null>(null);
  const [pick, setPick] = useState<Picked | undefined>();
  const [linked, setLinked] = useState<Linked>({ chat: false, apps: false, card: false });
  const [looked, setLooked] = useState(false);
  const cloud = status.keys.cloud;
  const [account, setAccount] = useState<boolean | null>(null);


  useEffect(() => {
    if (home) return;
    void post<Status>("/api/onboarding/workspace").then(async (s) => { await connect(); onStatus(s); setHome(true); }, (e: Error) => toast(e.message));
  }, [home, onStatus]);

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
  const had = useRef<Record<(typeof ALL)[number], boolean>>({ cloud: true, chat: true, apps: true, card: true });
  const due = useRef<Act[]>([]);
  const clear = useRef(true);
  clear.current = open === null;
  const play = useWhenHere(() => { if (clear.current) for (const what of due.current.splice(0)) show(what); });
  useEffect(() => {
    const has = { cloud: account ?? had.current.cloud, ...linked };
    for (const what of ALL) if (has[what] && !had.current[what]) due.current.push(SHOWS[what]);
    had.current = looked ? has : { ...had.current, cloud: has.cloud };
    play();
  }, [account, linked, looked, open, play]);

  const count = (account ? 1 : 0) + (linked.chat ? 1 : 0) + (linked.apps ? 1 : 0) + (linked.card ? 1 : 0);
  useEffect(() => report(count / 4), [count, report]);

  const row = (what: What) => {
    // Payments still need a personal cloud; the Opal account uses the shared cloud.
    const can = cloud || what !== "card";
    return {
      ...LINKS[what],
      state: linked[what] ? "done" as const : can ? "active" as const : "idle" as const,
      ...(what === "card" ? { info: { ...LINKS.card.info, text: can ? LINKS.card.info.text : `${FIRST}. ${LINKS.card.info.text}` } } : {}),
      action: !can || !home ? null : linked[what] ? "Change" : "Open",
      onAction: () => { setPick(undefined); setOpen(what); },
    };
  };
  const shut = useCallback(() => setOpen(null), []);
  return (
    <>
      <ul className="onb-bullets">
        <AccountBullet {...LINKS.cloud} onChange={setAccount} />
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
