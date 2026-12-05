import { type Collection, type Contact, type Correspondence, type PersonalMapping, serialise } from "@egg/schema";
import { afterEach, expect, it } from "vitest";
import { Egg } from "../src/egg.ts";
import { applyOps, undoBatch } from "../src/data/ops.ts";
import { Services } from "../src/services.ts";
import { directPersonalLookup } from "../src/personal/view-tools.ts";
import { search } from "../src/data/search.ts";
import { eggTools } from "../src/runs/tools.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { range } from "../src/personal/time.ts";
import { intake } from "../src/personal/mail.ts";
import { catalogSearch } from "../src/personal/search.ts";
import { newEgg } from "./fixture.ts";

const active: Services[] = [];
const services = (egg: Egg) => {
  const s = new Services(egg, { driver: new FakeDriver(), keys: {}, fetcher: fetch });
  active.push(s);
  return s;
};
afterEach(async () => {
  while (active.length) {
    const s = active.pop()!;
    await s.stop();
    await s.egg.close();
  }
});
const field = (id: string, name: string, type: Collection["fields"][number]["type"]) => ({ id, name, type });
const col = (id: string, fields: Collection["fields"], mappings?: PersonalMapping[]): Collection => ({
  id,
  name: id.slice(2),
  title: "f_title",
  fields: [field("f_title", "Name", "text"), ...fields],
  ...(mappings ? { personal: { version: 1, mappings } } : {}),
});
const owner = { field: "f_owner", is: "owner" };
const put = (egg: Egg, ...cols: Collection[]) =>
  egg.store.userEdit(
    cols.map((c) => ({ path: `collections/${c.id}.json`, content: serialise(c) })),
    "Change sources",
  );
const write = (egg: Egg, id: string, collection: string, data: Record<string, unknown>) =>
  applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", id, collection, data }] });
const edit = (egg: Egg, id: string, set: Record<string, unknown>) =>
  applyOps(egg.data, { actor: "user", ops: [{ op: "record.update", id, set }] });
const w = range("Europe/London", "2026-10-20", "2026-11-07", Date.parse("2026-10-24T10:00Z"));
const ownerField = field("f_owner", "Assignee", "person");
const done = field("f_done", "Done", "checkbox");

it("discovers old and newly landed sources, keeps stable field bindings through rename and replays undo", async () => {
  const egg = await newEgg(false);
  const a = col("c_red", [ownerField, done, field("f_birth", "Birthday", "date")]);
  const b = col("c_blue", [field("f_owner", "Attendee", "person"), field("f_start", "Appointment time", "date")]);
  await put(egg, a, b);
  write(egg, "r_a", a.id, { f_title: "Approve repair", f_owner: "me" });
  write(egg, "r_b", a.id, { f_title: "Analyst task", f_owner: "helper", f_birth: "2026-10-24" });
  write(egg, "r_c", b.id, { f_title: "Pickup", f_owner: "owner", f_start: "2026-10-24T10:00:00Z" });
  const s = services(egg),
    p = s.personal;
  expect(
    p
      .summary(w)
      .rows.map((r) => r.title)
      .sort(),
  ).toEqual(["Approve repair", "Pickup"]);
  const c = { ...a, id: "c_xylophone" };
  await put(egg, c);
  write(egg, "r_d", c.id, { f_title: "Water plants", f_owner: "owner" });
  expect(p.summary(w).rows).toHaveLength(3);
  await put(egg, { ...a, fields: a.fields.map((f) => (f.id === "f_owner" ? { ...f, name: "Tends" } : f)) });
  const task = p.summary(w).rows.find((r) => r.source.id === "r_a")!;
  const changed = edit(egg, "r_a", { f_done: true });
  expect(() => p.act({ key: task.key, op: "done", revision: task.revision }, w)).toThrow(/changed/);
  undoBatch(egg.data, changed.batch);
  expect(p.summary(w).rows.find((r) => r.source.id === "r_a")?.title).toBe("Approve repair");
});

it("answers personal agenda lookups from the owner’s commitments even when a helper has a routine", async () => {
  const egg = await newEgg(false);
  const s = services(egg);
  const first = egg.definition.hatchlings.h_first!;
  const helper = { ...first, id: "h_tidy", kind: "tidier", name: "Pip", job: "Review records", schedule: "daily 08:00" };
  await egg.store.userEdit([{ path: "hatchlings/h_tidy.json", content: serialise(helper) }], "Schedule Pip");
  const bookings = col("c_care", [ownerField, field("f_start", "Start", "date")], [
    { kind: "calendar", owner, when: [], date: "f_start", repeat: { days: 7, zone: "Europe/London" } },
  ]);
  const tasks = col("c_chores", [ownerField, done, field("f_due", "Due", "date")], [
    { kind: "tasks", owner, when: [], date: "f_due", done: { field: "f_done", is: true } },
  ]);
  await put(egg, bookings, tasks);
  write(egg, "r_pip", bookings.id, { f_title: "Review records", f_owner: "h_tidy", f_start: "2026-10-24T08:00:00Z" });
  const tools = eggTools(s, { id: "chat", hatchling: first, tree: null, origin: "chat" });
  const lookup = tools.find(t => t.name === "personal_agenda")!;
  const onSaturday = () => lookup.handler({ start: "2026-10-31", end: "2026-10-31", zone: w.zone }).then(JSON.parse);
  expect(lookup.readOnly).toBe(true);
  expect((await onSaturday()).entries).toEqual([]);
  write(egg, "r_yoga", bookings.id, { f_title: "Yoga", f_owner: "owner", f_start: "2026-10-24T09:00:00" });
  write(egg, "r_laundry", tasks.id, { f_title: "Laundry", f_owner: "owner", f_due: "2026-10-31" });
  write(egg, "r_sunday", tasks.id, { f_title: "Sunday lunch", f_owner: "owner", f_due: "2026-11-01" });
  expect((await onSaturday()).entries).toEqual([
    expect.objectContaining({ kind: "tasks", title: "Laundry" }),
    expect.objectContaining({ kind: "calendar", title: "Yoga", date: "2026-10-31T09:00:00Z", repeat: { days: 7, zone: w.zone } }),
  ]);
  edit(egg, "r_laundry", { f_done: true });
  expect((await onSaturday()).entries.map((r: { title: string }) => r.title)).toEqual(["Yoga"]);
});

it("preserves local recurring times across DST, applies one exception, and rolls missed tasks to one row", async () => {
  const egg = await newEgg(false),
    s = services(egg);
  const m: PersonalMapping = { kind: "calendar", owner, when: [], date: "f_start", repeat: { days: 7, zone: "Europe/London" } };
  const c = col("c_care", [ownerField, field("f_start", "Start", "date")], [m]);
  await put(egg, c);
  write(egg, "r_book", c.id, { f_title: "Physiotherapy", f_owner: "owner", f_start: "2026-10-24T10:00:00" });
  const rows = s.personal.summary(w).rows;
  expect(rows.map((r) => r.date)).toEqual(["2026-10-24T09:00:00Z", "2026-10-31T10:00:00Z", "2026-11-07T10:00:00Z"]);
  s.personal.act({ ...rows[1], op: "skip" }, w);
  s.personal.act({ ...rows[2], op: "move", date: "2026-11-06T10:00:00" }, w);
  const other = s.personal.summary({ ...w, zone: "Asia/Singapore" }).rows;
  expect(other.map((r) => r.key)).toEqual([rows[0].key, rows[2].key]);
  await put(egg, { ...c, personal: { version: 1, mappings: [{ ...m, kind: "tasks", repeat: { ...m.repeat!, retainMissed: true } }] } });
  const later = { ...w, now: Date.parse("2026-11-06T09:00Z") };
  const tasks = s.personal.summary(later).rows;
  expect(tasks).toHaveLength(1);
  expect(tasks[0].overdueCount).toBe(2);
  s.personal.act({ ...tasks[0], op: "done" }, later);
  expect(s.personal.summary(later).rows[0]?.overdueCount).toBe(1);
});

it("files native references once, gives owner moves precedence, and preserves links after reopen and undo", async () => {
  const egg = await newEgg(),
    s = services(egg),
    c = s.personal.catalog;
  write(egg, "r_invoice", "c_orders", { f_name: "Invoice" });
  egg.db.run("INSERT INTO files(id,name,at) VALUES('file_pass','Ticket.pdf','2026-12-05')");
  c.edit({ op: "create", folder: "", name: "Bike", revision: c.revision });
  c.edit({ op: "create", folder: "", name: "Japan", revision: c.revision });
  const [bike, japan] = c.roots();
  for (const item of [
    { kind: "page", id: "p_home" },
    { kind: "record", id: "r_invoice" },
    { kind: "file", id: "file_pass" },
  ] as const)
    c.edit({ op: "add", folder: "", to: bike.id, item, revision: c.revision });
  const pdf = { kind: "file" as const, id: "file_pass" };
  c.edit({ op: "add", folder: "", to: bike.id, item: pdf, revision: c.revision });
  expect(c.placements()).toHaveLength(3);
  const revision = c.revision;
  c.edit({ op: "move", folder: bike.id, to: japan.id, item: pdf, revision });
  expect(() => c.edit({ op: "add", folder: "", item: pdf, to: bike.id, revision }, "h_helper")).toThrow(/changed/);
  c.edit({ op: "add", folder: "", item: pdf, to: bike.id, revision: c.revision }, "h_helper");
  expect(c.placements().filter((p) => p.ref === "file:file_pass")).toEqual([{ folder: japan.id, ref: "file:file_pass" }]);
  expect(catalogSearch(c, "Invoice", [])[0]?.crumb).toBe("Bike");
  const gone = applyOps(egg.data, { actor: "user", ops: [{ op: "record.delete", id: "r_invoice" }] });
  expect(catalogSearch(c, "Invoice", [])).toEqual([]);
  undoBatch(egg.data, gone.batch);
  s.personal.pin("calendar", true);
  await egg.store.flush();
  await s.stop();
  await egg.close();
  active.pop();
  const fresh = services(await Egg.open(egg.dir));
  expect(fresh.personal.summary(w).pins).toEqual(["calendar"]);
  expect(fresh.personal.catalog.placements()).toHaveLength(3);
});

it("replays three external messages, closes only the evidenced obligation, and remembers what was actually read", async () => {
  const s = services(await newEgg(false)),
    db = s.egg.db;
  const c = { id: "shop", name: "Bike shop", channel: "telegram", address: "123", inboxAccount: "sales" } as Contact;
  const line = (i: number, text: string): Correspondence => ({
    seq: i,
    contact: c.id,
    address: c.address!,
    account: "sales",
    direction: "in",
    senderType: "contact",
    channel: c.channel,
    message: "m" + i,
    text,
    at: `2026-10-24T09:0${i}:00Z`,
  });
  const lines = [
    line(1, "Booking BK-10. We will send you a quote. We owe you a refund."),
    line(2, "Booking BK-10. Still checking parts."),
    line(3, "Booking BK-10. Your quote is £65. Please approve the repair."),
  ];
  intake(db, "worker", [c], [lines[2], lines[0], lines[1], lines[1]]);
  db.run("INSERT INTO proposals VALUES('pr_x','','waiting','{}')");
  const rows = s.personal.summary(w).rows,
    inbox = rows.filter((r) => r.kind === "inbox");
  expect(inbox).toHaveLength(1);
  expect(inbox[0].unread).toBe(3);
  expect(rows.filter((r) => r.kind === "waiting").map((r) => r.title)).toEqual(["Bike shop · refund"]);
  expect(rows.filter((r) => r.kind === "tasks")).toHaveLength(1);
  const messages = s.personal.thread(inbox[0].key);
  expect(messages.map((x) => x.text)).toEqual(lines.map((x) => x.text));
  s.personal.seen(
    inbox[0].key,
    messages.map((x) => x.id),
  );
  intake(db, "worker", [c], lines);
  expect(s.personal.summary(w).rows.find((r) => r.kind === "inbox")?.unread).toBe(0);
  intake(db, "worker", [], []);
  expect(s.personal.summary(w).rows).toEqual([]);
});

it("shares a list check with My Tasks, deduplicates passes by provider and keeps codes out of Live", async () => {
  const egg = await newEgg(false),
    s = services(egg);
  const task = col("c_items", [ownerField, done]),
    list = col(
      "c_lists",
      [ownerField, { ...field("f_items", "Items", "relation"), to: task.id }],
      [{ kind: "lists", owner, when: [], children: "f_items", checked: "f_done" }],
    );
  const pass = col(
    "c_travel",
    [ownerField, ...["code", "account", "booking"].map((k) => field("f_" + k, k, "text"))],
    [{ kind: "passes", owner, when: [], original: "f_code", identity: { provider: "rail", account: "f_account", subject: "f_booking" } }],
  );
  await put(egg, task, list, pass, { ...pass, id: "c_import" });
  write(egg, "r_pack", task.id, { f_title: "Pack helmet", f_owner: "owner" });
  write(egg, "r_spare", task.id, { f_title: "Spare bag" });
  write(egg, "r_list", list.id, { f_title: "Packing", f_owner: "owner", f_items: ["r_pack", "r_spare"] });
  for (const [id, collection] of [
    ["r_pass", pass.id],
    ["r_mail", "c_import"],
  ])
    write(egg, id, collection, { f_title: "Rail ticket", f_owner: "owner", f_account: "A", f_booking: "BK-10", f_code: "123456" });
  const rows = s.personal.summary(w).rows,
    l = rows.find((r) => r.kind === "lists")!,
    p = rows.find((r) => r.kind === "passes")!;
  expect(rows.filter((r) => r.kind === "tasks")).toHaveLength(1);
  expect(p.evidence).toHaveLength(2);
  const child = l.children![0];
  s.personal.act({ ...l, op: "check", child: child.id, childRevision: child.revision }, w);
  expect(s.personal.summary(w).rows.filter((r) => r.kind === "tasks")).toHaveLength(0);
  s.personal.act({ ...p, op: "hide" }, w);
  expect(s.personal.summary(w).rows.filter((r) => r.kind === "passes")).toHaveLength(0);
});

it("expires Live while the delivery stays open, survives dismissal and rejects late replay after completion", async () => {
  const egg = await newEgg(false),
    s = services(egg);
  const c = col(
    "c_tracking",
    [
      ownerField,
      field("f_party", "Debtor", "person"),
      ...["start", "updated", "end"].map((k) => field("f_" + k, k, "date")),
      field("f_seq", "Sequence", "number"),
      done,
    ],
    [
      { kind: "waiting", when: [], owner, party: "f_party", done: { field: "f_done", is: true } },
      {
        kind: "live",
        when: [],
        owner,
        date: "f_start",
        activity: { sequence: "f_seq", updated: "f_updated", end: "f_end", freshMinutes: 15, terminal: { field: "f_done", is: true } },
      },
    ],
  );
  await put(egg, c);
  const id = "r_delivery";
  write(egg, id, c.id, {
    f_title: "Bike delivery",
    f_owner: "owner",
    f_party: "Shop",
    f_start: "2026-12-05T23:00:00Z",
    f_updated: "2026-12-05T23:52:00Z",
    f_end: "2026-12-06T01:00:00Z",
    f_seq: 1,
  });
  const at = (time: string) => range("UTC", null, null, Date.parse(time));
  const rows = (t: string) => s.personal.summary(at(t)).rows;
  const live = rows("2026-12-05T23:58Z").find((r) => r.kind === "live")!;
  s.personal.act({ ...live, op: "collapse" }, at("2026-12-05T23:58Z"));
  expect(rows("2026-12-06T00:01Z").map((r) => r.kind)).toEqual(["waiting"]);
  edit(egg, id, { f_seq: 2, f_updated: "2026-12-06T00:02Z" });
  expect(rows("2026-12-06T00:03Z").find((r) => r.kind === "live")?.collapsed).toBe(true);
  edit(egg, id, { f_seq: 2, f_updated: "2026-12-06T00:16Z" });
  expect(rows("2026-12-06T00:18Z").map((r) => r.kind)).toEqual(["waiting"]);
  edit(egg, id, { f_done: true, f_seq: 4 });
  edit(egg, id, { f_done: false, f_seq: 3 });
  expect(rows("2026-12-06T00:16Z").some((r) => r.kind === "live")).toBe(false);
});

it("binds a literal folder block once and keeps its authored page and placements on reopen", async () => {
  const egg = await newEgg(),
    s = services(egg);
  const original = {
    ...egg.definition.pages.p_home,
    id: "p_trips",
    kind: "folder",
    title: "Receipts",
    components: [
      { id: "root", component: "Page", children: ["files"] },
      {
        id: "files",
        component: "FolderView",
        items: [
          { kind: "folder", ref: "d_city", label: "City" },
          { kind: "page", ref: "p_home", in: "d_city" },
          { kind: "file", ref: "file_pass", in: "d_city" },
          { kind: "file", ref: "file_pass", in: "d_city" },
        ],
      },
    ],
  };
  await egg.store.userEdit([{ path: "pages/p_trips.json", content: serialise(original) }], "File receipts");
  egg.db.run("INSERT INTO files(id,name,at) VALUES('file_pass','Pass.pdf','2026-12-05')");
  const key = JSON.stringify(["p_trips", "files"]),
    root = s.personal.summary(w).bindings[key];
  expect(root).toBeTruthy();
  const folders = s.personal.catalog.roots();
  expect(folders.find((f) => f.name === "City")?.parent).toBe(root);
  expect(s.personal.catalog.placements()).toHaveLength(2);
  await egg.store.flush();
  await s.stop();
  await egg.close();
  active.pop();
  const next = services(await Egg.open(egg.dir));
  expect(next.personal.summary(w).bindings[key]).toBe(root);
  expect(next.personal.catalog.roots()).toEqual(folders);
  expect(next.personal.catalog.placements()).toHaveLength(2);
  expect(next.egg.definition.pages.p_trips.components).toEqual(original.components);
});

it("shares a recurring checklist occurrence without completing the series", async () => {
  const egg = await newEgg(false),
    s = services(egg);
  const tasks = col(
    "c_care",
    [ownerField, done, field("f_start", "Start", "date")],
    [{ kind: "tasks", owner, when: [], date: "f_start", done: { field: "f_done", is: true }, repeat: { zone: w.zone, days: 7 } }],
  );
  const list = col(
    "c_cares",
    [ownerField, { ...field("f_items", "Care", "relation"), to: tasks.id }],
    [{ kind: "lists", owner, when: [], children: "f_items", checked: "f_done" }],
  );
  await put(egg, tasks, list);
  write(egg, "r_water", tasks.id, { f_title: "Water fern", f_owner: "owner", f_start: "2026-10-24" });
  write(egg, "r_ferns", list.id, { f_title: "Fern care", f_owner: "owner", f_items: ["r_water"] });
  const initial = s.personal.summary(w).rows,
    task = initial.find((r) => r.kind === "tasks")!,
    parent = initial.find((r) => r.kind === "lists")!,
    child = parent.children![0];
  expect(task.key).toBe(child.occurrence);
  s.personal.act({ ...parent, op: "check", child: child.id, childRevision: child.revision, childOccurrence: child.occurrence }, w);
  const after = s.personal.summary(w).rows;
  expect(after.find((r) => r.kind === "lists")?.children?.[0].checked).toBe(true);
  expect(after.find((r) => r.kind === "tasks")?.date).toBe("2026-10-31");
  s.personal.act({ ...parent, op: "check", child: child.id, childRevision: child.revision, childOccurrence: child.occurrence }, w);
  expect(s.personal.summary(w).rows.find((r) => r.kind === "tasks")?.key).toBe(task.key);
});

it("withdraws an invalidated pass and its searched credential immediately, and restores the mapping on undo", async () => {
  const egg = await newEgg(false),
    s = services(egg);
  const c = col(
    "c_credentials",
    [ownerField, field("f_secret", "Pickup code", "text")],
    [{ kind: "passes", owner, when: [], original: "f_secret" }],
  );
  await put(egg, c);
  write(egg, "r_credential", c.id, { f_title: "Pickup", f_secret: "UNIQUE881", f_owner: "owner" });
  expect(s.personal.summary(w).rows[0].code).toBe("UNIQUE881");
  await put(egg, { ...c, fields: c.fields.map((f) => (f.id === "f_secret" ? { ...f, hidden: true } : f)) });
  expect(s.personal.summary(w).rows).toHaveLength(0);
  expect(egg.db.get("SELECT 1 FROM search WHERE text LIKE '%UNIQUE881%'")).toBeUndefined();
  expect(egg.db.get<{ status: string }>("SELECT status FROM personal_sources WHERE id=?", c.id)?.status).toBe("awaiting");
  await put(egg, c);
  expect(s.personal.summary(w).rows[0].code).toBe("UNIQUE881");
});

it("separates provider conversations and keeps outbound-only contacts out of the personal Inbox", async () => {
  const s = services(await newEgg(false)),
    db = s.egg.db;
  const c = { id: "shop", name: "Shop", channel: "email", address: "shop@example.test", inboxAccount: "a" } as Contact;
  const base: Correspondence = {
    seq: 1,
    contact: c.id,
    channel: c.channel,
    account: "a",
    address: c.address!,
    message: "1",
    at: "2026-10-24T09:00:00Z",
    text: "Booking BK-102. We will send you a quote by Friday.",
    direction: "in",
    senderType: "contact",
    conversation: "quotes",
  };
  intake(
    db,
    "worker",
    [c],
    [
      base,
      { ...base, seq: 2, message: "2", conversation: "returns", text: "Hello" },
      { ...base, seq: 3, message: "3", conversation: "new", direction: "out", senderType: "owner" },
    ],
  );
  const rows = s.personal.summary(w).rows;
  expect(rows.filter((r) => r.kind === "inbox")).toHaveLength(2);
  expect(rows.find((r) => r.kind === "waiting")?.date).toBe("2026-10-30");
});

it("stores exact desktop positions per folder and keeps an item's icon when filed elsewhere", async () => {
  const egg = await newEgg();
  const catalog = services(egg).personal.catalog;
  const { editDesktop, readDesktop } = await import("../src/personal/desktop.ts");
  const child = catalog.edit({ op:"create", folder:"unfiled", name:"Design", revision:catalog.revision })!;
  egg.db.run("INSERT INTO files(id,name,mime,at) VALUES('file_notes','Notes.txt','text/plain','2026-12-05'),('file_photo','Photo.png','image/png','2026-12-05')");
  const ref = "file:file_notes";
  editDesktop(catalog, "unfiled", { op:"position",ref,point:{ x:137,y:209 } });
  editDesktop(catalog, "unfiled", { op:"icon",ref,image:"file_photo",icon:null });
  editDesktop(catalog, child, { op:"background",image:"file_photo" });
  catalog.edit({op:"add",folder:"unfiled",to:child,item:{kind:"file",id:"file_notes"},revision:catalog.revision});
  expect(readDesktop(catalog, "unfiled")).toMatchObject({ background:null,positions:{[ref]:{x:137,y:209}} });
  expect(readDesktop(catalog, child)).toMatchObject({background:"file_photo",positions:{},icons:{[ref]:{image:"file_photo"}}});
  expect(() => editDesktop(catalog, child, {op:"background",image:"file_notes"})).toThrow(/image/);
  expect(() => editDesktop(catalog, "removed", {op:"position",ref,point:{x:1,y:3}})).toThrow(/removed/);
  editDesktop(catalog, child, {op:"icon",ref,image:null,icon:null});
  editDesktop(catalog, child, {op:"background",image:null});
  expect(readDesktop(catalog, child)).toMatchObject({background:null,icons:{}});
});

it("answers empty personal lookups without offering shortcuts or creating approvals", async () => {
  const s = services(await newEgg(false));
  const thread = s.stage.thread;
  const tools = eggTools(s,{id:"lookup",tree:null,hatchling:s.egg.definition.hatchlings.h_first!,thread,origin:"chat"});
  for (const term of ["my schedule","my tasks","my messages","my refunds","my tickets","my checklists","my saved finds","my files"]) {
    s.stage.bubble("user",term,{thread});
    await directPersonalLookup(term,tools);
  }
  expect(s.proposals.list("waiting").filter(p => p.kind === "rail-view")).toEqual([]);
  expect(s.stage.history(thread).filter(b => b.personalView)).toEqual([]);
  expect(s.personal.summary(w).pins).toEqual([]);
  expect(await directPersonalLookup("What is Pip’s schedule?",tools)).toBeUndefined();
  expect(search(s.egg.db,"my schedule")[0]?.ref).toBe("action:calendar");
});

it("backfills schedules across modules and requests one real approval only while that view adds value", async () => {
  const s = services(await newEgg(false)), egg = s.egg;
  const dateField = field("f_date","Date","date");
  const meals = {...col("c_meals",[dateField],[]),name:"Scheduled entries",icon:"calendar"};
  const training = {...col("c_training",[dateField],[]),name:"Workout sessions"};
  const staff = {...col("c_staff",[dateField],[]),name:"Staff schedule",icon:"calendar"};
  await put(egg,meals,training,staff);
  const date = Temporal.Now.plainDateISO().toString();
  for (const [c,id,name] of [[meals,"r_meal","Lunch"],[training,"r_gym","Strength training"],[staff,"r_staff","Staff shift"]] as const)
    write(egg,id,c.id,{f_title:name,f_date:date});
  const thread = s.stage.thread, req = "What’s my schedule in general?";
  s.stage.bubble("user",req,{thread});
  const tools = eggTools(s,{id:"lookup",tree:null,hatchling:egg.definition.hatchlings.h_first!,thread,origin:"chat"});
  const agenda = tools.find(t => t.name === "personal_agenda")!;
  expect(JSON.parse(await agenda.handler({})).entries.map((r:{title:string})=>r.title)).toEqual(["Lunch","Strength training"]);
  expect(s.proposals.list("waiting")).toHaveLength(0);
  await directPersonalLookup(req,tools);
  await directPersonalLookup(req,tools);
  const proposals = s.proposals.list("waiting");
  expect(proposals).toHaveLength(1);
  expect(proposals[0]).toMatchObject({kind:"rail-view",title:"Add Calendar to your rail"});
  expect(proposals[0]!.why).toContain("2 appointments");
  expect(s.personal.summary(w).pins).toEqual([]);
  await s.turn("Yes please");
  expect(s.personal.summary(w).pins).toEqual(["calendar"]);
  expect(s.proposals.get(proposals[0]!.id)?.status).toBe("accepted");
});

it("reuses a module calendar with equivalent content and withdraws an approval whose data disappears", async () => {
  const s = services(await newEgg(false)), egg = s.egg;
  const c = {...col("c_plan",[field("f_date","Date","date")],[]),name:"Meal plan"};
  await put(egg,c);
  const date = Temporal.Now.plainDateISO().toString();
  write(egg,"r_one",c.id,{f_title:"Breakfast",f_date:date});
  const thread = s.stage.thread;
  const tools = eggTools(s,{id:"run_a",tree:null,hatchling:egg.definition.hatchlings.h_first!,thread,origin:"chat"});
  const req = () => directPersonalLookup("my calendar",tools);
  await req();
  expect(s.stage.history(thread).at(-1)?.personalOriginal).toEqual({kind:"record",id:"r_one"});
  write(egg,"r_two",c.id,{f_title:"Lunch",f_date:date});
  const ask = () => directPersonalLookup("my calendar",eggTools(s,{id:"run_b",tree:null,hatchling:egg.definition.hatchlings.h_first!,thread,origin:"chat"}));
  await ask();
  const card = s.proposals.list("waiting")[0]!;
  await egg.store.userEdit([{path:"views/v_plan.json",content:serialise({id:"v_plan",collection:c.id,name:"Meals calendar",layout:"calendar",fields:["f_title","f_date"],layouts:{calendar:{date:"f_date"}}})}],"Show the same meals in their module");
  await ask();
  expect(s.stage.history(thread).at(-1)?.personalOriginal).toEqual({kind:"view",id:"v_plan"});
  expect((await s.proposals.decide(card.id,true)).status).toBe("stale");
  expect(s.personal.summary(w).pins).toEqual([]);
});

it("treats a helper-delivered file as grounds to offer Folders, preserving the owner's choice", async () => {
  const s = services(await newEgg(false));
  const add = (id: string, source: string) => s.egg.db.run(
    "INSERT INTO files (id,name,mime,size,at,source) VALUES (?,?,?,1,?,?)",
    id, "sample", "text/plain", new Date().toISOString(), source);
  add("file_wallpaper", "appearance");
  expect(s.personal.summary(w).hasDesktop).toBe(false);
  add("file_delivery", "h_first");
  expect(s.personal.summary(w)).toMatchObject({ hasDesktop: true, pins: [] });
  s.personal.pin("folders", false);
  expect(s.personal.summary(w)).toMatchObject({ hasDesktop: true, declinedViews: ["folders"], pins: [] });
});
