// What the Hub keeps for the wallet (plan/44-wallet.md): the card, sealed, with what may be shown of it, and every
// payment a hatchling asked for. One card.
import type { Payment, PaymentAsk, PaymentState, WalletShown } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";

type CardRow = { shown: string; iv: string; ct: string };
type PaymentRow = { id: string; at: string; hatchling: string; by: string | null; approval: string; shop: string; what: string; amount: number; currency: string; state: PaymentState; note: string | null; filled_at: string | null };

export function migrateWallet(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS wallet (id INTEGER PRIMARY KEY CHECK (id = 1), shown TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL, at TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, at TEXT NOT NULL, hatchling TEXT NOT NULL, by TEXT, approval TEXT NOT NULL UNIQUE, shop TEXT NOT NULL, what TEXT NOT NULL,
    amount REAL NOT NULL, currency TEXT NOT NULL, state TEXT NOT NULL, note TEXT, filled_at TEXT)`);
}

export function getCard(sql: Sql): { shown: WalletShown; sealed: Sealed } | null {
  const row = sql.exec<CardRow>(`SELECT shown, iv, ct FROM wallet WHERE id = 1`)[0];
  return row ? { shown: JSON.parse(row.shown) as WalletShown, sealed: { iv: row.iv, ct: row.ct } } : null;
}

export function putCard(sql: Sql, shown: WalletShown, sealed: Sealed, now: Date): void {
  sql.exec(`INSERT INTO wallet (id, shown, iv, ct, at) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET shown = excluded.shown, iv = excluded.iv, ct = excluded.ct, at = excluded.at`,
    JSON.stringify(shown), sealed.iv, sealed.ct, now.toISOString());
}

export const dropCard = (sql: Sql): boolean => sql.exec(`DELETE FROM wallet WHERE id = 1 RETURNING id`).length > 0;

const toPayment = (r: PaymentRow): Payment => ({ id: r.id, at: r.at, hatchling: r.hatchling, by: r.by, shop: r.shop, what: r.what, amount: r.amount, currency: r.currency, state: r.state, note: r.note });

export function addPayment(sql: Sql, id: string, ask: PaymentAsk, now: Date): Payment {
  sql.exec(`INSERT INTO payments (id, at, hatchling, by, approval, shop, what, amount, currency, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'asked') ON CONFLICT(approval) DO NOTHING`,
    id, now.toISOString(), ask.hatchling, ask.by, ask.approval, ask.shop, ask.what, ask.amount, ask.currency);
  return paymentFor(sql, ask.hatchling, ask.approval)!;
}

/** A payment by the approval it was asked with. Only its own hatchling's. */
export function paymentFor(sql: Sql, hatchling: string, approval: string): Payment | null {
  const row = sql.exec<PaymentRow>(`SELECT * FROM payments WHERE approval = ? AND hatchling = ?`, approval, hatchling)[0];
  return row ? toPayment(row) : null;
}

/** Moves a payment on. Only from asked, or from filled to failed. False when it had moved already. */
export function setPayment(sql: Sql, id: string, state: PaymentState, note: string | null, now: Date): boolean {
  const from = state === "failed" ? ["asked", "filled"] : ["asked"];
  return sql.exec(`UPDATE payments SET state = ?, note = ?, filled_at = CASE WHEN ? = 'filled' THEN ? ELSE filled_at END WHERE id = ? AND state IN (${from.map(() => "?").join(", ")}) RETURNING id`,
    state, note, state, now.toISOString(), id, ...from).length > 0;
}

export const listPayments = (sql: Sql, limit = 20): Payment[] => sql.exec<PaymentRow>(`SELECT * FROM payments ORDER BY at DESC LIMIT ?`, limit).map(toPayment);

/** What was typed into a checkout this month, in one currency. */
export function spentIn(sql: Sql, currency: string, now: Date): number {
  const month = now.toISOString().slice(0, 7);
  const row = sql.exec<{ total: number | null }>(`SELECT SUM(amount) AS total FROM payments WHERE state = 'filled' AND currency = ? AND substr(filled_at, 1, 7) = ?`, currency, month)[0];
  return Math.round((row?.total ?? 0) * 100) / 100;
}
