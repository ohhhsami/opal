// What the Hub keeps for the wallet (plan/44-wallet.md): the cards, each sealed under its own seal name with what may
// be shown of it, and every payment a hatchling asked for.
import { shortId, type Payment, type PaymentAsk, type PaymentState, type WalletShown } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import type { Sealed } from "../vault-crypto.ts";

/** What is kept of a card, before this month's spending is added. */
export type Kept = Omit<WalletShown, "spent">;
type CardRow = { id: string; shown: string; seal: string; iv: string; ct: string };
type PaymentRow = { id: string; at: string; hatchling: string; by: string | null; approval: string; card_id: string | null; card: string | null; shop: string; what: string; amount: number; currency: string; state: PaymentState; note: string | null; filled_at: string | null };

export function migrateWallet(sql: Sql): void {
  sql.exec(`CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, shown TEXT NOT NULL, seal TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL, at TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, at TEXT NOT NULL, hatchling TEXT NOT NULL, by TEXT, approval TEXT NOT NULL UNIQUE, shop TEXT NOT NULL, what TEXT NOT NULL,
    amount REAL NOT NULL, currency TEXT NOT NULL, state TEXT NOT NULL, note TEXT, filled_at TEXT)`);
  for (const column of ["card_id", "card"]) { try { sql.exec(`ALTER TABLE payments ADD COLUMN ${column} TEXT`); } catch { /* It is there. */ } }
  // The wallet held one card before it held several. That card moves over, under the seal name it was sealed with.
  try {
    const old = sql.exec<{ shown: string; iv: string; ct: string; at: string }>(`SELECT shown, iv, ct, at FROM wallet WHERE id = 1`)[0];
    if (old) {
      const id = `card_${shortId()}`;
      sql.exec(`INSERT INTO cards (id, shown, seal, iv, ct, at) VALUES (?, ?, 'wallet:card', ?, ?, ?)`, id, JSON.stringify({ ...JSON.parse(old.shown), id, note: "" }), old.iv, old.ct, old.at);
      sql.exec(`UPDATE payments SET card_id = ? WHERE card_id IS NULL`, id);
    }
    sql.exec(`DROP TABLE wallet`);
  } catch { /* No old wallet. */ }
}

export const cardsOf = (sql: Sql): Kept[] => sql.exec<CardRow>(`SELECT shown FROM cards ORDER BY at`).map((r) => JSON.parse(r.shown) as Kept);

export function getCard(sql: Sql, id: string): { shown: Kept; seal: string; sealed: Sealed } | null {
  const row = sql.exec<CardRow>(`SELECT * FROM cards WHERE id = ?`, id)[0];
  return row ? { shown: JSON.parse(row.shown) as Kept, seal: row.seal, sealed: { iv: row.iv, ct: row.ct } } : null;
}

export function addCard(sql: Sql, shown: Kept, seal: string, sealed: Sealed, now: Date): void {
  sql.exec(`INSERT INTO cards (id, shown, seal, iv, ct, at) VALUES (?, ?, ?, ?, ?, ?)`, shown.id, JSON.stringify(shown), seal, sealed.iv, sealed.ct, now.toISOString());
}

export const setShown = (sql: Sql, shown: Kept): boolean => sql.exec(`UPDATE cards SET shown = ? WHERE id = ? RETURNING id`, JSON.stringify(shown), shown.id).length > 0;
export const dropCard = (sql: Sql, id: string): boolean => sql.exec(`DELETE FROM cards WHERE id = ? RETURNING id`, id).length > 0;

const toPayment = (r: PaymentRow): Payment => ({ id: r.id, at: r.at, hatchling: r.hatchling, by: r.by, card: r.card, shop: r.shop, what: r.what, amount: r.amount, currency: r.currency, state: r.state, note: r.note });

export function addPayment(sql: Sql, id: string, ask: PaymentAsk, label: string, now: Date): void {
  sql.exec(`INSERT INTO payments (id, at, hatchling, by, approval, card_id, card, shop, what, amount, currency, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'asked') ON CONFLICT(approval) DO NOTHING`,
    id, now.toISOString(), ask.hatchling, ask.by, ask.approval, ask.card, label, ask.shop, ask.what, ask.amount, ask.currency);
}

/** A payment by the approval it was asked with, and the card it is for. Only its own hatchling's. */
export function paymentFor(sql: Sql, hatchling: string, approval: string): (Payment & { cardId: string | null; filledAt: string | null }) | null {
  const row = sql.exec<PaymentRow>(`SELECT * FROM payments WHERE approval = ? AND hatchling = ?`, approval, hatchling)[0];
  return row ? { ...toPayment(row), cardId: row.card_id, filledAt: row.filled_at } : null;
}

/** Moves a payment on. Only from asked, or from filled to failed. False when it had moved already. */
export function setPayment(sql: Sql, id: string, state: PaymentState, note: string | null, now: Date): boolean {
  const from = state === "failed" ? ["asked", "filled"] : ["asked"];
  return sql.exec(`UPDATE payments SET state = ?, note = ?, filled_at = CASE WHEN ? = 'filled' THEN ? ELSE filled_at END WHERE id = ? AND state IN (${from.map(() => "?").join(", ")}) RETURNING id`,
    state, note, state, now.toISOString(), id, ...from).length > 0;
}

/** A fill that typed nothing is asked again: the card was never in the page, so it leaves the month. */
export function putBackPayment(sql: Sql, id: string): boolean {
  return sql.exec(`UPDATE payments SET state = 'asked', filled_at = NULL WHERE id = ? AND state = 'filled' RETURNING id`, id).length > 0;
}

export const listPayments = (sql: Sql, limit = 20): Payment[] => sql.exec<PaymentRow>(`SELECT * FROM payments ORDER BY at DESC, rowid DESC LIMIT ?`, limit).map(toPayment);

/** What was typed into a checkout this month with one card. */
export function spentWith(sql: Sql, card: string, now: Date): number {
  const month = now.toISOString().slice(0, 7);
  const row = sql.exec<{ total: number | null }>(`SELECT SUM(amount) AS total FROM payments WHERE state = 'filled' AND card_id = ? AND substr(filled_at, 1, 7) = ?`, card, month)[0];
  return Math.round((row?.total ?? 0) * 100) / 100;
}
