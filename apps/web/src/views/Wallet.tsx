// The wallet (plan/44-wallet.md): prepaid cards the owner tops up, each with a note on what it is for, which
// hatchlings pay with after a yes on each amount. A card goes once to the connected cloud and is sealed there; this
// page keeps nothing and is only ever shown each card's brand, last four, note, limits and the payments. Labels and
// data only (E16).
import { cardLabel, type Payment, type WalletShown, type WalletState, WALLET_MAX } from "@egg/schema";
import { useEffect, useState } from "react";
import { del, get, post, put } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";
import { WalletForm } from "./WalletForm.tsx";

type State = WalletState & { cloud?: false; shared?: boolean };
const money = (n: number, currency: string): string => `${n.toFixed(2)} ${currency}`;
const SAID: Record<Payment["state"], string> = { asked: "Waiting", filled: "Paid", denied: "Denied", expired: "Expired", failed: "Not paid" };

export function Wallet({ adding, onDone }: {
  /** Setup's pop-up (plan/48-onboarding.md): the form for a new card is open from the start, and leaving it is `onDone`. */
  adding?: boolean; onDone?: () => void;
} = {}) {
  const [state, setState] = useState<State | null>(null);
  /** The form: a new card, or the card being changed. */
  const [open, setOpen] = useState<"new" | WalletShown | null>(adding ? "new" : null);
  const shut = () => { setOpen(null); if (adding) onDone?.(); };
  const [busy, setBusy] = useState("");
  useEffect(() => void get<State>("/api/wallet").then(setState).catch((e: Error) => toast(e.message)), []);
  const cards = state?.cards ?? [];
  const send = (which: string, work: () => Promise<State>, said: string) => {
    if (busy) return;
    setBusy(which);
    void work().then((next) => { setState(next); shut(); toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(""));
  };
  const status = !state ? "" : state.cloud === false ? "Sign in to Opal first" : cards.length === 1 ? cardLabel(cards[0]!) : cards.length ? `${cards.length} cards` : "No card";
  const canAdd = state && state.cloud !== false && !open && cards.length < WALLET_MAX;
  return (
    <Link icon="wallet" label="Wallet" state={status} ok={cards.length ? true : null} action={canAdd ? "Add card" : undefined} onAction={() => setOpen("new")}>
      {open && state?.shared && <div className="link-busy">Kept on Opal’s shared cloud</div>}
      {open && state && state.cloud !== false && (
        <WalletForm codeAtCheckout={state.shared} key={open === "new" ? "new" : open.id} open={open} cards={cards} busy={busy} onCancel={shut}
          onAdd={(card) => send("save", () => post<State>("/api/wallet", card), "Card added")}
          onSave={(limits) => open !== "new" && send("save", () => put<State>(`/api/wallet/${open.id}`, limits), "Card changed")}
          onRemove={() => open !== "new" && send("remove", () => del<State>(`/api/wallet/${open.id}`), "Card removed")} />
      )}
      {!open && cards.length > 0 && (
        <div className="link-pick" data-wrap>
          <ul className="wallet-cards">
            {cards.map((c) => (
              <li key={c.id}>
                <span className="wallet-card-name">{cardLabel(c)}<span>{c.note || "Anything"}</span></span>
                <span>{money(c.spent, c.currency)} of {money(c.perMonth, c.currency)}</span>
                <button type="button" className="chip" onClick={() => setOpen(c)}>Change</button>
              </li>
            ))}
          </ul>
          {state!.payments.length > 0 && (
            <ul className="link-list" data-payments>
              {state!.payments.slice(0, 6).map((p) => (
                <li key={p.id} title={p.by ?? undefined}><span>{p.shop}</span><span>{p.card ?? ""}</span><span>{money(p.amount, p.currency)}</span><span data-state={p.state}>{SAID[p.state]}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Link>
  );
}
