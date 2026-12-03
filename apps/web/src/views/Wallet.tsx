// The wallet (plan/44-wallet.md): prepaid cards the owner tops up, each with a note on what it is for, which
// hatchlings pay with after a yes on each amount. A card goes once to the owner's own cloud and is sealed there; this
// page keeps nothing and is only ever shown each card's brand, last four, note, limits and the payments. Labels and
// data only (E16).
import { cardLabel, type Payment, type WalletEdit, type WalletPut, type WalletShown, type WalletState, WALLET_MAX } from "@egg/schema";
import { useEffect, useState } from "react";
import { del, get, post, put } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";

type State = WalletState & { cloud?: false };
type Typed = Record<"number" | "expiry" | "cvc" | "name" | "postcode" | "note" | "currency" | "perPurchase" | "perMonth", string>;
const EMPTY: Typed = { number: "", expiry: "", cvc: "", name: "", postcode: "", note: "", currency: "EUR", perPurchase: "", perMonth: "" };
const money = (n: number, currency: string): string => `${n.toFixed(2)} ${currency}`;
const SAID: Record<Payment["state"], string> = { asked: "Waiting", filled: "Paid", denied: "Denied", expired: "Expired", failed: "Not paid" };

export function Wallet() {
  const [state, setState] = useState<State | null>(null);
  /** The form: a new card, or the card being changed. */
  const [open, setOpen] = useState<"new" | WalletShown | null>(null);
  const [typed, setTyped] = useState<Typed>(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => void get<State>("/api/wallet").then(setState).catch(() => undefined), []);
  const cards = state?.cards ?? [];
  const shut = () => { setOpen(null); setTyped(EMPTY); };
  const send = (work: Promise<State>, said: string) => {
    setBusy(true);
    void work.then((next) => { setState(next); shut(); toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(false));
  };
  const change = (c: WalletShown) => { setTyped({ ...EMPTY, note: c.note, currency: c.currency, perPurchase: String(c.perPurchase), perMonth: String(c.perMonth) }); setOpen(c); };
  const limitsFilled = typed.currency && Number(typed.perPurchase) > 0 && Number(typed.perMonth) > 0;
  const filled = open === "new" ? typed.number && typed.expiry && typed.cvc && typed.name && limitsFilled : limitsFilled;
  const limits: WalletEdit = { note: typed.note, currency: typed.currency.trim().toUpperCase(), perPurchase: Number(typed.perPurchase), perMonth: Number(typed.perMonth) };
  const submit = () => {
    if (open === "new") send(post<State>("/api/wallet", { ...typed, ...limits } satisfies WalletPut), "Card added");
    else if (open) send(put<State>(`/api/wallet/${open.id}`, limits), "Card changed");
  };
  const field = (key: keyof Typed, label: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <input className="well" placeholder={label} aria-label={label} spellCheck={false} value={typed[key]} onChange={(e) => setTyped({ ...typed, [key]: e.target.value })} {...extra} />
  );
  const status = !state ? "" : state.cloud === false ? "Set up the cloud first" : cards.length === 1 ? cardLabel(cards[0]!) : cards.length ? `${cards.length} cards` : "No card";
  const canAdd = state && state.cloud !== false && !open && cards.length < WALLET_MAX;
  return (
    <Link icon="wallet" label="Wallet" state={status} ok={cards.length ? true : null} action={canAdd ? "Add card" : undefined} onAction={() => { setTyped(EMPTY); setOpen("new"); }}>
      {open && (
        <form className="link-form" data-stack autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (filled && !busy) submit(); }}>
          <span className="link-note">{open === "new" ? "Prepaid or virtual card" : cardLabel(open)}</span>
          {open === "new" && (
            <>
              {field("number", "Card number", { inputMode: "numeric", autoFocus: true, autoComplete: "off" })}
              <span className="link-fields">
                {field("expiry", "MM/YY", { inputMode: "numeric", autoComplete: "off" })}
                {field("cvc", "Security code", { inputMode: "numeric", type: "password", autoComplete: "off" })}
              </span>
              <span className="link-fields">
                {field("name", "Name on card", { autoComplete: "off" })}
                {field("postcode", "Postcode", { autoComplete: "off" })}
              </span>
            </>
          )}
          {field("note", "Use for, if anything: groceries, travel…", { maxLength: 200, autoFocus: open !== "new" })}
          <span className="link-fields">
            <label className="link-labelled"><span>Currency</span>{field("currency", "Currency", { maxLength: 3 })}</label>
            <label className="link-labelled"><span>Each purchase</span>{field("perPurchase", "Most per purchase", { inputMode: "decimal" })}</label>
            <label className="link-labelled"><span>Each month</span>{field("perMonth", "Most per month", { inputMode: "decimal" })}</label>
          </span>
          <span>
            {open !== "new" && <button type="button" className="egg-button" data-tone="red" disabled={busy} onClick={() => send(del<State>(`/api/wallet/${open.id}`), "Card removed")}>Remove</button>}
            <button type="button" className="egg-button" onClick={shut}>Cancel</button>
            <button type="submit" className="egg-button" data-tone="accent" disabled={!filled || busy}>{open === "new" ? "Add" : "Save"}</button>
          </span>
        </form>
      )}
      {!open && cards.length > 0 && (
        <div className="link-pick" data-wrap>
          <ul className="wallet-cards">
            {cards.map((c) => (
              <li key={c.id}>
                <span className="wallet-card-name">{cardLabel(c)}<span>{c.note || "Anything"}</span></span>
                <span>{money(c.spent, c.currency)} of {money(c.perMonth, c.currency)}</span>
                <button type="button" className="chip" onClick={() => change(c)}>Change</button>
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
