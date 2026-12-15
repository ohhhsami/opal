// The wallet's form (plan/44-wallet.md): a new card, or the note and limits of one kept. Labels on every field, the
// number grouped with its brand, the expiry with its slash, currencies by name, amounts in that currency (E16).
import { cardBrand, cardLabel, type WalletEdit, type WalletPut, type WalletShown } from "@egg/schema";
import { useMemo, useState, type ReactNode } from "react";
import { amount, currencies, digits, expiryError, formatExpiry, formatNumber, localCurrency, numberError, shape, symbol } from "./card-input.ts";

type Typed = Record<"number" | "expiry" | "cvc" | "name" | "postcode" | "note" | "currency" | "perPurchase" | "perMonth", string>;
/** Which card, said wherever one is asked for (plan/44-wallet.md). */
export const CARD_RULE = "Only a card from a separate account made for Opal, best a virtual one. Never your personal card.";
const USES = ["Groceries", "Travel", "Subscriptions", "Online shopping"];

function Field({ label, error, suffix, pick, wide, children }: { label: string; error?: string | null; suffix?: string; pick?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <label className="link-labelled" data-bad={error ? "" : undefined} data-wide={wide ? "" : undefined}>
      <span>{label}</span>
      <span className="well-wrap" data-pick={pick ? "" : undefined} data-suffix={suffix ? "" : undefined}>{children}{suffix && <span className="well-suffix">{suffix}</span>}</span>
      {error && <span className="link-error">{error}</span>}
    </label>
  );
}

export function WalletForm({ codeAtCheckout, open, cards, busy, onCancel, onAdd, onSave, onRemove }: {
  codeAtCheckout?: boolean; open: "new" | WalletShown; cards: WalletShown[]; busy: string;
  onCancel: () => void; onAdd: (card: WalletPut) => void; onSave: (limits: WalletEdit) => void; onRemove: () => void;
}) {
  const fresh = open === "new";
  const usual = fresh ? (cards[0]?.currency ?? localCurrency()) : open.currency;
  const [t, setT] = useState<Typed>(() => fresh
    ? { number: "", expiry: "", cvc: "", name: "", postcode: "", note: "", currency: usual, perPurchase: "", perMonth: "" }
    : { number: "", expiry: "", cvc: "", name: "", postcode: "", note: open.note, currency: open.currency, perPurchase: String(open.perPurchase), perMonth: String(open.perMonth) });
  /** Fields left once: their errors show from then on, not while the owner is still typing. */
  const [left, setLeft] = useState<Set<keyof Typed>>(new Set());
  const set = (key: keyof Typed, value: string) => setT((x) => ({ ...x, [key]: value }));
  const leave = (key: keyof Typed) => () => setLeft((x) => new Set(x).add(key));
  const list = useMemo(() => currencies([usual, "EUR", "USD", "GBP", ...cards.map((c) => c.currency)]), [usual, cards]);
  const money = symbol(t.currency);
  const brand = digits(t.number).length >= 2 ? cardBrand(digits(t.number)) : "";
  const cvcLength = shape(t.number).cvc;

  const errors = {
    number: numberError(t.number, left.has("number")),
    expiry: expiryError(t.expiry, left.has("expiry")),
    cvc: left.has("cvc") && t.cvc && t.cvc.length !== cvcLength ? `${cvcLength} digits` : null,
    perMonth: Number(t.perPurchase) > Number(t.perMonth) && t.perMonth ? "Less than one purchase" : null,
  };
  const limits: WalletEdit = { note: t.note, currency: t.currency, perPurchase: Number(t.perPurchase), perMonth: Number(t.perMonth) };
  const limitsOk = Number(t.perPurchase) > 0 && Number(t.perMonth) > 0 && !errors.perMonth;
  const cardOk = numberError(t.number, true) === null && digits(t.number).length >= 12 && expiryError(t.expiry, true) === null && (codeAtCheckout || t.cvc.length === cvcLength) && t.name.trim() !== "";
  const ok = limitsOk && (!fresh || cardOk);
  const submit = () => {
    if (!ok || busy) return;
    if (fresh) onAdd({ ...limits, number: digits(t.number), expiry: t.expiry, cvc: t.cvc, name: t.name, postcode: t.postcode });
    else onSave(limits);
  };

  return (
    <form className="link-form wallet-form" data-stack autoComplete="on" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <span className="link-note" data-rule={fresh ? "" : undefined}>{fresh ? CARD_RULE : cardLabel(open)}</span>
      {fresh && (
        <>
          <span className="link-fields">
            <Field label="Card number" error={errors.number} suffix={brand && brand !== "Card" ? brand : undefined}>
              <input className="well" name="cc-number" autoComplete="cc-number" inputMode="numeric" autoFocus spellCheck={false} placeholder="1234 5678 9012 3456"
                value={t.number} onChange={(e) => set("number", formatNumber(e.target.value))} onBlur={leave("number")} />
            </Field>
          </span>
          <span className="link-fields">
            <Field label="Expiry" error={errors.expiry}>
              <input className="well" name="cc-exp" autoComplete="cc-exp" inputMode="numeric" placeholder="MM/YY" maxLength={5}
                value={t.expiry} onChange={(e) => set("expiry", formatExpiry(e.target.value, t.expiry))} onBlur={leave("expiry")} />
            </Field>
            {codeAtCheckout ? <span className="link-note">Enter the security code at checkout.</span> : <Field label="Security code" error={errors.cvc}>
              <input className="well" name="cc-csc" autoComplete="cc-csc" inputMode="numeric" type="password" placeholder={"0".repeat(cvcLength)} maxLength={cvcLength}
                value={t.cvc} onChange={(e) => set("cvc", digits(e.target.value).slice(0, cvcLength))} onBlur={leave("cvc")} />
            </Field>}
          </span>
          <span className="link-fields">
            <Field label="Name on card">
              <input className="well" name="cc-name" autoComplete="cc-name" spellCheck={false} value={t.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label="Postcode">
              <input className="well" name="postal-code" autoComplete="postal-code" spellCheck={false} maxLength={16} value={t.postcode} onChange={(e) => set("postcode", e.target.value)} />
            </Field>
          </span>
        </>
      )}
      <span className="link-fields">
        <Field label="Use for">
          <input className="well" placeholder="Anything" maxLength={200} autoFocus={!fresh} value={t.note} onChange={(e) => set("note", e.target.value)} />
        </Field>
      </span>
      <span className="link-chips" data-start>
        {USES.map((u) => <button key={u} type="button" className="chip" aria-pressed={t.note === u} onClick={() => set("note", t.note === u ? "" : u)}>{u}</button>)}
      </span>
      <span className="link-fields">
        <Field label="Currency" pick>
          <select className="well" value={t.currency} onChange={(e) => set("currency", e.target.value)}>
            {list.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Each purchase" suffix={money}>
          <input className="well" inputMode="decimal" placeholder="50" value={t.perPurchase} onChange={(e) => set("perPurchase", amount(e.target.value))} />
        </Field>
        <Field label="Each month" suffix={money} error={errors.perMonth}>
          <input className="well" inputMode="decimal" placeholder="200" value={t.perMonth} onChange={(e) => set("perMonth", amount(e.target.value))} />
        </Field>
      </span>
      <span>
        {!fresh && <button type="button" className="egg-button" data-tone="red" data-busy={busy === "remove" || undefined} disabled={!!busy} onClick={onRemove}>Remove</button>}
        <button type="button" className="egg-button" disabled={!!busy} onClick={onCancel}>Cancel</button>
        <button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "save" || undefined} disabled={!ok || !!busy}>{fresh ? "Add" : "Save"}</button>
      </span>
    </form>
  );
}
