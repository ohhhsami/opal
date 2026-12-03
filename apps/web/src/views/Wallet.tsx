// The wallet (plan/44-wallet.md): a prepaid card the owner tops up, which hatchlings pay with after a yes on each
// amount. The card goes once to the owner's own cloud and is sealed there; this page keeps nothing and is only ever
// shown the brand, the last four, the limits and the payments. Labels and data only (E16).
import { type Payment, type WalletPut, type WalletState } from "@egg/schema";
import { useEffect, useState } from "react";
import { del, get, put } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";

type State = WalletState & { cloud?: false };
type Typed = Record<"number" | "expiry" | "cvc" | "name" | "postcode" | "currency" | "perPurchase" | "perMonth", string>;
const EMPTY: Typed = { number: "", expiry: "", cvc: "", name: "", postcode: "", currency: "EUR", perPurchase: "", perMonth: "" };
const money = (n: number, currency: string): string => `${n.toFixed(2)} ${currency}`;
const SAID: Record<Payment["state"], string> = { asked: "Waiting", filled: "Paid", denied: "Denied", expired: "Expired", failed: "Not paid" };

export function Wallet() {
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<Typed>(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => void get<State>("/api/wallet").then(setState).catch(() => undefined), []);
  const card = state?.card ?? null;
  const shut = () => { setOpen(false); setTyped(EMPTY); };
  const send = (work: Promise<State>, said: string) => {
    setBusy(true);
    void work.then((next) => { setState(next); shut(); toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(false));
  };
  const filled = typed.number && typed.expiry && typed.cvc && typed.name && typed.currency && Number(typed.perPurchase) > 0 && Number(typed.perMonth) > 0;
  const submit = () => {
    const body: WalletPut = { ...typed, currency: typed.currency.trim().toUpperCase(), perPurchase: Number(typed.perPurchase), perMonth: Number(typed.perMonth) };
    send(put<State>("/api/wallet", body), "Card added");
  };
  const field = (key: keyof Typed, label: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <input className="well" placeholder={label} aria-label={label} spellCheck={false} value={typed[key]} onChange={(e) => setTyped({ ...typed, [key]: e.target.value })} {...extra} />
  );
  const status = !state ? "" : state.cloud === false ? "Set up the cloud first" : card ? `${card.brand} ${card.last4}, ${money(state.spent, card.currency)} of ${money(card.perMonth, card.currency)} this month` : "No card";
  return (
    <Link icon="wallet" label="Wallet" state={status} ok={card ? true : null} action={state && state.cloud !== false && !open ? (card ? "Change" : "Add card") : undefined} onAction={() => { if (card) setTyped({ ...EMPTY, currency: card.currency, perPurchase: String(card.perPurchase), perMonth: String(card.perMonth) }); setOpen(true); }}>
      {open && (
        <form className="link-form" data-stack autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (filled && !busy) submit(); }}>
          <span className="link-note">Prepaid or virtual card</span>
          {field("number", "Card number", { inputMode: "numeric", autoFocus: true, autoComplete: "off" })}
          <span className="link-fields">
            {field("expiry", "MM/YY", { inputMode: "numeric", autoComplete: "off" })}
            {field("cvc", "Security code", { inputMode: "numeric", type: "password", autoComplete: "off" })}
          </span>
          <span className="link-fields">
            {field("name", "Name on card", { autoComplete: "off" })}
            {field("postcode", "Postcode", { autoComplete: "off" })}
          </span>
          <span className="link-fields">
            <label className="link-labelled"><span>Currency</span>{field("currency", "Currency", { maxLength: 3 })}</label>
            <label className="link-labelled"><span>Each purchase</span>{field("perPurchase", "Most per purchase", { inputMode: "decimal" })}</label>
            <label className="link-labelled"><span>Each month</span>{field("perMonth", "Most per month", { inputMode: "decimal" })}</label>
          </span>
          <span>
            {card && <button type="button" className="egg-button" data-tone="red" disabled={busy} onClick={() => send(del<State>("/api/wallet"), "Card removed")}>Remove</button>}
            <button type="button" className="egg-button" onClick={shut}>Cancel</button>
            <button type="submit" className="egg-button" data-tone="accent" disabled={!filled || busy}>Add</button>
          </span>
        </form>
      )}
      {!open && card && (
        <div className="link-pick" data-wrap>
          <span>Up to {money(card.perPurchase, card.currency)} a purchase. Expires {card.expiry}</span>
          {state!.payments.length > 0 && (
            <ul className="link-list">
              {state!.payments.slice(0, 6).map((p) => (
                <li key={p.id}><span>{p.shop}</span><span>{money(p.amount, p.currency)}</span><span data-state={p.state}>{SAID[p.state]}</span><span>{p.by ?? ""}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Link>
  );
}
