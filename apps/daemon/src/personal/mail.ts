import { saveMailFacts } from "./correspondence.ts";
import type { Contact, Correspondence, PersonalRow } from "@egg/schema";
import type { Db } from "../data/db.ts";

export type Message = {
  id: string;
  thread: string;
  contact: string;
  sender: string;
  at: string;
  text: string;
  seen: number;
  direction?: "in" | "out";
};
export function intake(db: Db, account: string, contacts: Contact[], receipts: Correspondence[]) {
  const allowed = new Map(contacts.map((c) => [c.id, c]));
  return db.transaction(() => {
    let changed = false;
    for (const old of db.all<{ thread: string; contact: string }>("SELECT DISTINCT thread,contact FROM personal_messages")) {
      const c = allowed.get(old.contact);
      const [origin, channel, bot, address] = JSON.parse(old.thread);
      if (
        !c ||
        origin !== account ||
        channel !== c.channel ||
        (c.inboxAccount !== undefined && c.inboxAccount !== bot) ||
        address !== c.address
      ) {
        db.run("DELETE FROM personal_messages WHERE thread=?", old.thread);
        changed = true;
      }
    }
    for (const r of receipts) {
      const c = allowed.get(r.contact);
      if (
        !c ||
        !c.address ||
        c.address !== r.address ||
        c.channel !== r.channel ||
        (c.inboxAccount !== undefined && c.inboxAccount !== r.account) ||
        (r.direction === "in" ? r.senderType !== "contact" : r.direction !== "out" || r.senderType !== "owner")
      )
        continue;
      const thread = JSON.stringify([account, r.channel, r.account, r.address, c.id, r.conversation ?? r.address]);
      const id = JSON.stringify([thread, r.message]);
      const inserted = db.run(
        "INSERT OR IGNORE INTO personal_messages(id,thread,contact,sender,at,text,direction,seq,seen) VALUES(?,?,?,?,?,?,?,?,?)",
        id,
        thread,
        c.id,
        c.name,
        r.at,
        r.text,
        r.direction,
        r.seq,
        +(r.direction === "out"),
      ).changes;
      if (inserted) {
        changed = true;
        if (r.direction === "in") saveMailFacts(db, { id, thread, contact: c.id, sender: c.name, at: r.at, text: r.text, seen: 0 });
      }
    }
    return changed;
  });
}

export function inbox(db: Db): PersonalRow[] {
  return db
    .all<Message & { unread: number }>(
      `SELECT * FROM (SELECT m.*, ROW_NUMBER() OVER(PARTITION BY thread ORDER BY at DESC,seq DESC,id DESC) AS n,
    SUM(1-seen) OVER(PARTITION BY thread) AS unread FROM personal_messages m WHERE EXISTS(SELECT 1 FROM personal_messages a WHERE a.thread=m.thread AND a.direction='in')) WHERE n=1 ORDER BY at DESC`,
    )
    .map((m) => ({
      kind: "inbox",
      key: m.thread,
      title: m.sender,
      context: JSON.parse(m.thread)[1],
      source: { kind: "thread", id: m.thread },
      revision: m.id,
      evidence: [{ kind: "thread", id: m.thread }],
      unread: m.unread,
      preview: m.text,
      date: m.at,
      thread: m.thread,
    }));
}
