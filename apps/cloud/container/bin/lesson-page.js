// Runs inside each page while the owner teaches. It turns what they do into steps: a click, text typed, an option
// picked, a tick, Enter, a scroll. Each step says what it acted on the way a person would name it (its role and
// name, its label), with its place in the page as the last resort. A password is noted, never read.
// Loaded as text by egg-lesson.mjs. Only the top page records: a frame inside it does not.
(() => {
  if (window !== window.top || window.__eggTeachOn) return;
  window.__eggTeachOn = true;

  const send = (step) => { try { window.__eggTeach(JSON.stringify(step)); } catch { /* The recorder has gone. */ } };
  const clean = (text, max = 100) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const TYPED = new Set(["text", "search", "email", "url", "tel", "number", "password", "date", "time", "datetime-local", "month", "week", ""]);
  const typed = (el) => el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && TYPED.has((el.getAttribute("type") ?? "").toLowerCase()));

  function roleOf(el) {
    const given = el.getAttribute("role");
    if (given) return given;
    switch (el.tagName) {
      case "A": return el.hasAttribute("href") ? "link" : "generic";
      case "BUTTON": case "SUMMARY": return "button";
      case "SELECT": return "combobox";
      case "TEXTAREA": return "textbox";
      case "IMG": return "img";
      case "INPUT": {
        const type = (el.getAttribute("type") ?? "text").toLowerCase();
        if (type === "checkbox" || type === "radio") return type;
        if (["button", "submit", "reset", "image"].includes(type)) return "button";
        if (type === "search") return "searchbox";
        if (type === "range") return "slider";
        return "textbox";
      }
      default: return "generic";
    }
  }

  function labelOf(el) {
    const by = el.getAttribute("aria-labelledby");
    if (by) return clean(by.split(/\s+/).map((id) => document.getElementById(id)?.innerText ?? "").join(" "));
    const label = el.labels?.[0];
    if (!label) return "";
    // A label often wraps its field. Its words are the label; the field's own text, such as a list's options, is not.
    const copy = label.cloneNode(true);
    for (const field of copy.querySelectorAll("select, textarea, input, button")) field.remove();
    return clean(copy.textContent);
  }

  function nameOf(el, role) {
    const aria = clean(el.getAttribute("aria-label"));
    if (aria) return aria;
    const label = labelOf(el);
    if (label) return label;
    if (el.tagName === "INPUT" && role === "button") return clean(el.value || el.getAttribute("alt"));
    if (["button", "link", "tab", "menuitem", "option", "checkbox", "radio", "switch", "treeitem"].includes(role)) return clean(el.innerText || el.getAttribute("title") || el.querySelector("img[alt]")?.getAttribute("alt"));
    return clean(el.getAttribute("title") || el.getAttribute("alt"));
  }

  /** A short path to the element: from the nearest ancestor with an id, by tag and position. */
  function cssOf(el) {
    const parts = [];
    for (let node = el; node && node.nodeType === 1 && parts.length < 6; node = node.parentElement) {
      if (node.id && /^[A-Za-z][\w-]*$/.test(node.id) && document.querySelectorAll(`#${node.id}`).length === 1) { parts.unshift(`#${node.id}`); break; }
      if (node === document.body) { parts.unshift("body"); break; }
      const same = [...(node.parentElement?.children ?? [])].filter((c) => c.tagName === node.tagName);
      parts.unshift(`${node.tagName.toLowerCase()}${same.length > 1 ? `:nth-of-type(${same.indexOf(node) + 1})` : ""}`);
    }
    return parts.join(" > ").slice(0, 300);
  }

  function target(el) {
    const role = roleOf(el);
    const t = { role };
    const name = nameOf(el, role);
    if (name) t.name = name;
    const label = labelOf(el);
    if (label && label !== name) t.label = label;
    const placeholder = clean(el.getAttribute("placeholder"));
    if (placeholder) t.placeholder = placeholder;
    const testId = el.getAttribute("data-testid") ?? el.getAttribute("data-test-id");
    if (testId) t.testId = testId.slice(0, 80);
    if (!name && role === "generic") {
      const text = clean(el.innerText, 80);
      if (text && el.children.length < 4) t.text = text;
    }
    t.css = cssOf(el);
    return t;
  }

  /** What was last noted as typed into each field, so the same text is not noted twice. */
  const noted = new WeakMap();
  function typedIn(el) {
    const secret = el.tagName === "INPUT" && (el.getAttribute("type") ?? "").toLowerCase() === "password";
    const value = el.isContentEditable ? clean(el.innerText, 500) : String(el.value ?? "").slice(0, 500);
    if (noted.get(el) === value) return;
    noted.set(el, value);
    send(secret ? { act: "fill", target: target(el), secret: true } : { act: "fill", target: target(el), value });
  }

  document.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    const hit = event.target instanceof Element ? event.target : null;
    if (!hit) return;
    const el = hit.closest("a[href], button, summary, select, input, textarea, [role], [onclick], [data-testid], [contenteditable]") ?? hit;
    // A click into a field only puts the cursor there; what is typed or picked is the step.
    if (typed(el) || el.tagName === "SELECT" || el.isContentEditable) return;
    if (el.tagName === "INPUT" && ["checkbox", "radio"].includes(el.type)) return;
    // A label passes its click to its field, which reports for itself.
    const label = hit.closest("label");
    if (label?.control && !hit.closest("a[href], button")) return;
    send({ act: "click", target: target(el) });
  }, true);

  document.addEventListener("change", (event) => {
    const el = event.target;
    if (!(el instanceof Element)) return;
    if (el.tagName === "SELECT") send({ act: "select", target: target(el), value: clean(el.selectedOptions[0]?.label ?? el.value, 200) });
    else if (el.tagName === "INPUT" && ["checkbox", "radio"].includes(el.type)) send({ act: "check", target: target(el), value: el.checked ? "on" : "off" });
    else if (typed(el)) typedIn(el);
  }, true);

  // Noted as it is typed, so the step sits where the typing happened. The recorder keeps the last of a run of them.
  document.addEventListener("input", (event) => {
    const el = event.target;
    if (el instanceof Element && typed(el)) typedIn(el);
  }, true);

  document.addEventListener("focusout", (event) => {
    const el = event.target;
    if (el instanceof HTMLElement && el.isContentEditable) typedIn(el);
  }, true);

  document.addEventListener("keydown", (event) => {
    if (!event.isTrusted || event.isComposing) return;
    const el = event.target instanceof HTMLElement ? event.target : null;
    if (event.key === "Enter" && el && el.tagName === "INPUT" && typed(el)) {
      // The text comes first: the page may leave before the field says it changed.
      typedIn(el);
      send({ act: "press", target: target(el), value: "Enter" });
    } else if (event.key === "Escape") send({ act: "press", value: "Escape" });
  }, true);

  let settle = null;
  let lastY = Math.round(window.scrollY);
  window.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      const y = Math.round(window.scrollY);
      if (Math.abs(y - lastY) < 200) return;
      lastY = y;
      send({ act: "scroll", y });
    }, 700);
  }, { passive: true });
})();
