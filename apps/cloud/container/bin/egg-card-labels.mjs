// Finds a checkout's card fields by the words a person reads beside them, for egg-card.mjs (plan/44-wallet.md).
// A shop may give its fields names that say nothing, and put "Card number" in a plain element above the box.
// `byWords` and `monthOnly` run inside the page, in one frame at a time, so each carries everything it needs.

/**
 * The words beside each field, in lower case, as they read once every sign is a space ("MM/YY" is "mm yy").
 * A text is of one kind only: `kind` in `byWords` decides which.
 */
export const WORDS = {
  name: ["name on card", "name on the card", "cardholder", "card holder", "card owner"],
  cvc: ["cvv", "cvc", "csc", "cvn", "cvv2", "cvc2", "security code", "card verification"],
  month: ["month", "mm"],
  year: ["year", "yy", "yyyy"],
  expiry: ["expiry", "expiration", "expires", "expire", "exp", "valid thru", "valid through", "valid until", "good thru", "mm yy", "mm yyyy", "month year"],
  number: ["card number", "card no", "card num", "card #"],
};

/**
 * Runs in the page. Returns the field for each of `kinds` it can find, by its own label first, then by the nearest
 * words before it. `taken` are fields already known to be something else: they are never given out again.
 * With `ask`, a field, it only answers what that field's own label says it is: `{ says }`, a kind or null, and
 * `{ not }`, true when its own words are plainly for something else (a search, an email, a gift card).
 */
export function byWords({ words, kinds, taken, ask }) {
  const found = {};
  const claimed = new Set(taken);
  const norm = (s) => ` ${String(s ?? "").toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim()} `;
  const has = (t, k) => words[k].some((w) => t.includes(` ${w} `));
  /** What a short text names, or null. Another card's or a date of birth's words name nothing here. */
  const kind = (t) => {
    if (t.length < 4 || t.length > 42 || /gift|voucher|coupon|promo|loyalty|member|reward|birth|issue/.test(t)) return null;
    if (has(t, "name")) return "name";
    if (has(t, "cvc")) return "cvc";
    // "Month" names a month only alone or beside a word for the expiry: "12 month plan" names nothing.
    const month = has(t, "month"), year = has(t, "year"), expiry = has(t, "expiry");
    if (month !== year && (expiry || !t.trim().includes(" "))) return month ? "month" : "year";
    if (expiry) return "expiry";
    return has(t, "number") ? "number" : null;
  };
  const own = (el) => norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(" "));
  const read = (el) => kind(own(el)) ?? kind(norm(el.textContent));
  const usable = (el) => {
    if (claimed.has(el) || el.disabled || el.readOnly) return false;
    if (el.tagName === "INPUT" && !["text", "tel", "number", "password", "search"].includes(el.type)) return false;
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };
  // A list is only ever a month or a year: under "Expiry" it is the month, and `monthOnly` finds the year after it.
  const fits = (el, k) => el.tagName === "INPUT" || k === "month" || k === "year" || k === "expiry";
  /** What the field's own label says: a label for it or around it, aria-labelledby, aria-label, its placeholder. */
  const named = (el) => {
    const root = el.getRootNode();
    const ids = (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
    const labels = [...(el.labels ?? []), ...ids.map((id) => root.getElementById?.(id)).filter(Boolean)];
    const aria = norm(el.getAttribute("aria-label"));
    const said = labels.map(read).find(Boolean) ?? kind(aria) ?? kind(norm(el.getAttribute("placeholder")));
    return { kind: said ?? null, other: !said && (labels.length > 0 || /[a-z]/.test(aria)) };
  };
  if (ask) {
    const said = norm([...(ask.labels ?? [])].map((l) => l.textContent).concat(ask.getAttribute("aria-label"), ask.getAttribute("placeholder"), ask.name, ask.id).join(" "));
    return { says: named(ask).kind, not: /gift|voucher|coupon|promo|loyalty|reward|birth|search|e ?mail|phone|mobile|password|user ?name|login/.test(said) };
  }
  const wanted = (k) => k && kinds.includes(k) && !found[k];
  const take = (k, el) => { found[k] = el; claimed.add(el); };

  const roots = [document];
  for (const root of roots) for (const el of root.querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
  for (const root of roots) {
    const fields = [...root.querySelectorAll("input, select")];
    for (const el of fields) {
      if (!usable(el)) continue;
      const k = named(el).kind;
      if (wanted(k) && fits(el, k)) take(k, el);
    }

    // The words alone, tied to no field: the first free box after them, in the smallest part of the page that has one.
    const near = (label, k) => {
      for (let up = label, i = 0; up && i < 5; up = up.parentElement, i++) {
        const free = [...up.querySelectorAll("input, select")].filter((f) => fits(f, k) && usable(f) && !named(f).other);
        const next = free.find((f) => label.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) ?? (free.length === 1 ? free[0] : null);
        if (next) return next;
      }
      return null;
    };
    if (!fields.some(usable)) continue;
    const texts = [];
    let order = 0;
    for (const el of root.querySelectorAll("*")) {
      if (el.closest("script, style, noscript, select, button, a, textarea") || own(el).trim() === "" || el.getClientRects().length === 0) continue;
      const k = read(el);
      if (wanted(k)) texts.push({ el, k, size: (kind(own(el)) ? own(el) : norm(el.textContent)).length, order: order++ });
    }
    // The shortest text of each kind is the label. They take their boxes in the order of the page, so two labels
    // in a row above two boxes in a row each get their own. A label that leads nowhere gives way to the next one.
    texts.sort((a, b) => a.size - b.size || a.order - b.order);
    while (texts.length) {
      const best = [...new Set(texts.map((t) => t.k))].map((k) => texts.find((t) => t.k === k)).sort((a, b) => a.order - b.order);
      for (const t of best) {
        const el = wanted(t.k) ? near(t.el, t.k) : null;
        if (el) take(t.k, el);
        texts.splice(texts.indexOf(t), 1);
      }
      for (let i = texts.length - 1; i >= 0; i--) if (!wanted(texts[i].k)) texts.splice(i, 1);
    }
  }
  return found;
}

/**
 * Runs in the page. One "Expiry" over two boxes: a list, or a box with room for two characters, holds the month only.
 * `whole` says the box takes the whole expiry. When it does not, `year` is the next box of its sort after it, or null.
 */
export function monthOnly({ el, taken }) {
  const list = el.tagName === "SELECT";
  if (!list && !(el.maxLength >= 1 && el.maxLength <= 2)) return { whole: true, year: null };
  const shown = (f) => {
    const box = f.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && !f.disabled && !f.readOnly && getComputedStyle(f).visibility !== "hidden" && (list || ["text", "tel", "number", "password"].includes(f.type));
  };
  const all = [...el.getRootNode().querySelectorAll(list ? "select" : "input")].filter((f) => f === el || shown(f));
  const next = all[all.indexOf(el) + 1];
  return { whole: false, year: next && !taken.includes(next) && (list || (next.maxLength >= 2 && next.maxLength <= 4)) ? next : null };
}
