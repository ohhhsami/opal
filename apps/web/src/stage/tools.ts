// The page tools: the drawer's function tools. They run in the page, so placing a card is a local state
// change that returns at once. Data goes by reference; the page fetches and renders.
import { parseMermaid } from "@egg/blocks";
import { type Arrangement, type Card, cardProblem, newId } from "@egg/schema";
import { toCard, toContent, toQuery } from "@egg/voice";
import { del, get, post } from "../api.ts";
import { parseRef } from "../focus.ts";
import { getState, go, setState, toast } from "../state.ts";
import { renamed, wantsToShow } from "./showing.ts";
import { applyArrangement, link, moveCard, undoCanvas } from "./canvas-store.ts";
import { floor, nameOf } from "./floor.ts";
import { giveFloor } from "./voice.ts";

type Args = Record<string, unknown>;
type Hit = { ref: string; kind: string; title: string };

const cardOf = (id: unknown): Card => {
  const card = getState().cards.find((c) => c.id === id);
  if (!card) throw new Error(`No card ${String(id)}. Cards: ${getState().cards.map((c) => c.id).join(", ") || "none"}`);
  return card;
};

async function fill(ref: string, value: unknown): Promise<unknown> {
  const parts = parseRef(ref);
  if (parts.record && parts.field) { await post("/api/fill", { record: parts.record, field: parts.field, value }); return { ok: true }; }
  // A target that is an input on screen rather than a stored field: type into it.
  const el = document.querySelector<HTMLElement>(`[data-egg-ref="${CSS.escape(ref)}"]`);
  const input = el instanceof HTMLInputElement ? el : el?.querySelector<HTMLInputElement>("input");
  if (!input) throw new Error("That target cannot be filled. Point at a field of a record");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(value ?? ""));
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
  return { ok: true };
}

export async function runTool(name: string, raw: unknown, screen?: string): Promise<unknown> {
  const a = (raw ?? {}) as Args;
  switch (name) {
    case "add_card": {
      const draft = toCard(a);
      // A diagram is parsed before it is placed. A syntax error goes back for one silent retry.
      if (draft.kind === "diagram" && draft.content.mermaid) { const error = await parseMermaid(draft.content.mermaid); if (error) throw new Error(`Mermaid syntax error: ${error}`); }
      const card: Card = { ...draft, id: newId("card") };
      setState((s) => ({ cards: [...s.cards, card] }));
      wantsToShow(card.id, "h_first");
      void post("/api/cards", { card }).catch(() => undefined);
      return { id: card.id };
    }
    case "picture": return picture(a);
    case "update_card": {
      const before = cardOf(a.id);
      const patch = Object.fromEntries(Object.entries(toContent(a.content, before.kind)).filter(([, v]) => v !== undefined && v !== null));
      const card: Card = { ...before, content: { ...before.content, ...patch } };
      const problem = cardProblem(card.kind, card.content);
      if (problem) throw new Error(problem);
      setState((s) => ({ cards: s.cards.map((c) => (c.id === card.id ? card : c)) }));
      void post("/api/cards", { card }).catch(() => undefined);
      return { ok: true };
    }
    case "connect": cardOf(a.from); cardOf(a.to); link(String(a.from), String(a.to), a.label ? String(a.label) : undefined); return { ok: true };
    case "move_card": cardOf(a.id); cardOf(a.next_to); moveCard(String(a.id), String(a.next_to), a.side as never); return { ok: true };
    case "remove_card": cardOf(a.id); setState((s) => ({ cards: s.cards.filter((c) => c.id !== a.id) })); void del(`/api/cards/${String(a.id)}`).catch(() => undefined); return { ok: true };
    case "arrange": setState({ arrangement: String(a.template) }); applyArrangement(a.template as Arrangement); return { ok: true };
    case "undo": return { undone: undoCanvas() };
    case "open": {
      const target = String(a.target ?? "").trim();
      const card = getState().cards.find((c) => c.id === target || `card:${c.id}` === target)
        ?? getState().cards.find((c) => c.content.title?.toLowerCase() === target.toLowerCase());
      if (card) { go({ stage: "open", canvasTarget: card.id }); return { opened: card.id }; }
      const def = getState().definition;
      if (def.pages[target]) { go({ room: false, page: target, record: null, stage: "closed", overlay: null }); return { opened: target }; }
      if (target.startsWith("r_")) { go({ record: target }); return { opened: target }; }
      const { hits } = await get<{ hits: Hit[] }>(`/api/search?q=${encodeURIComponent(target)}`);
      const hit = hits.find((h) => h.kind === "page") ?? hits.find((h) => h.kind === "record");
      if (!hit) throw new Error(`Nothing called "${target}"`);
      go(hit.kind === "page" ? { room: false, page: hit.ref, record: null, stage: "closed", overlay: null } : { record: hit.ref });
      return { opened: hit.ref, title: hit.title };
    }
    case "find": {
      const text = String(a.text ?? "");
      const onScreen = [...document.querySelectorAll<HTMLElement>("[data-egg-ref]")].filter((el) => (el.dataset.eggLabel ?? "").toLowerCase().includes(text.toLowerCase())).slice(0, 5).map((el) => ({ ref: el.dataset.eggRef, kind: el.dataset.eggKind, title: el.dataset.eggLabel, onScreen: true }));
      const { hits } = await get<{ hits: Hit[] }>(`/api/search?q=${encodeURIComponent(text)}`);
      return { results: [...onScreen, ...hits.slice(0, 6).map((h) => ({ ref: h.ref, kind: h.kind, title: h.title }))] };
    }
    case "read": {
      const spec = toQuery(a.query);
      if (!spec) throw new Error("A query needs a collection");
      const result = await post<{ kind: string; rows?: { id: string; data: Record<string, unknown> }[] }>("/api/query", { spec: { limit: 20, ...spec } });
      return result.kind === "rows" ? { rows: result.rows!.slice(0, 20).map((r) => ({ id: r.id, ...r.data })) } : result;
    }
    case "fill_field": case "select_option": return fill(String(a.ref ?? getState().focus?.ref ?? ""), a.value);
    // Work goes to the hatchling the drawer names, or the one with the floor.
    case "app_status": return get("/api/apps/status?name=" + encodeURIComponent(String(a.name ?? "")));
    case "ask_thinker": return post("/api/thinker", { task: String(a.task), screen, refs: a.refs ?? [], hatchling: typeof a.hatchling === "string" && a.hatchling ? a.hatchling : floor() ?? "h_first", ...(a.goal === true ? { goal: true } : {}) });
    case "give_floor": {
      const d = getState().definition;
      const said = String(a.hatchling ?? "").trim().toLowerCase();
      const id = d.hatchlings[String(a.hatchling)] ? String(a.hatchling) : Object.keys(d.hatchlings).find((h) => nameOf(d, h).toLowerCase() === said);
      if (!id) throw new Error(`No assistant called "${String(a.hatchling)}". Opal and helpers: ${Object.keys(d.hatchlings).map((h) => `${nameOf(d, h)} (${h})`).join(", ")}`);
      giveFloor(id);
      return { floor: id, name: nameOf(d, id) };
    }
    case "promote_card": return post("/api/promote", { card: cardOf(a.id), target: a.target === "page" ? "new" : String(a.target ?? "home") });
    case "ask_user": {
      const card: Card = { id: newId("card"), kind: "choice", content: { question: String(a.question), options: (a.options as string[]).slice(0, 5), askId: `local_${newId("card")}`, ...(a.several === true ? { several: true } : {}) } };
      setState((s) => ({ cards: [...s.cards, card] }));
      return { asked: true };
    }
  }
  throw new Error(`Unknown tool ${name}`);
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/**
 * The drawer's picture. Its place shimmers on the canvas at once and the call returns, so the voice is not held
 * while a picture is found or made; the card takes the place when it is kept in the egg (plan/31-pictures.md).
 */
function picture(a: Args): unknown {
  const find = str(a.find), make = str(a.make);
  if (!find && !make) throw new Error("Give find or make");
  const title = str(a.title)?.slice(0, 60), topic = str(a.topic)?.slice(0, 40), caption = str(a.caption)?.slice(0, 110);
  const holder = newId("card");
  setState((s) => ({ pending: [...s.pending, { id: holder, hatchling: "picture", kind: "image", ...(title ? { title } : {}), ...(topic ? { topic } : {}), at: Date.now() }] }));
  wantsToShow(holder, "h_first");
  const ask = make ? { prompt: make, style: a.style ?? "illustration" } : { search: find, want: a.style === "logo" ? "logo" : "any" };
  void post<{ id: string; source: string }>("/api/picture", ask).then((kept) => {
    const source = kept.source.split(" ")[0]!;
    const card: Card = {
      id: newId("card"), kind: "image",
      content: { ...(title ? { title } : {}), url: kept.id, ...(caption ? { text: caption } : {}), ...(/^https:/.test(source) ? { sources: [source] } : {}) },
      ...(topic ? { topic } : {}), ...(str(a.next_to) ? { nextTo: String(a.next_to) } : {}), ...(a.side ? { side: a.side as Card["side"] } : {}),
    };
    renamed(holder, card.id);
    setState((s) => ({ pending: s.pending.filter((p) => p.id !== holder), cards: [...s.cards, card] }));
    void post("/api/cards", { card }).catch(() => undefined);
  }).catch((e: Error) => {
    setState((s) => ({ pending: s.pending.filter((p) => p.id !== holder) }));
    toast(e.message);
  });
  return { placing: true };
}
