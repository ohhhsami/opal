// Reads JSON that is still being written. A file a hatchling is writing arrives a few letters at a time, and
// what is finished so far is worth showing. Only finished things are kept: a string that is not closed, a
// number that may still grow, and a half-written item of a list are left out until they are whole.

type Read = { value: unknown; whole: boolean } | null;

/** The value in the text so far, or undefined when nothing in it is finished yet. */
export function partialJson(text: string): unknown {
  let i = 0;
  const space = () => { while (i < text.length && (text[i] === " " || text[i] === "\n" || text[i] === "\t" || text[i] === "\r")) i++; };

  const string = (): string | null => {
    const start = i++;
    while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    if (i >= text.length) return null;
    i++;
    try { return JSON.parse(text.slice(start, i)) as string; } catch { return null; }
  };

  const object = (): Read => {
    i++;
    const out: Record<string, unknown> = {};
    const part: Read = { value: out, whole: false };
    for (;;) {
      space();
      if (text[i] === "}") { i++; return { value: out, whole: true }; }
      if (text[i] === ",") { i++; continue; }
      if (text[i] !== '"') return part;
      const key = string();
      if (key === null) return part;
      space();
      if (text[i] !== ":") return part;
      i++;
      const read = value();
      if (!read) return part;
      // A member that is itself still open is kept as far as it goes: that is how a page shows before it ends.
      out[key] = read.value;
      if (!read.whole) return part;
    }
  };

  const array = (): Read => {
    i++;
    const out: unknown[] = [];
    for (;;) {
      space();
      if (text[i] === "]") { i++; return { value: out, whole: true }; }
      if (text[i] === ",") { i++; continue; }
      const read = value();
      // An item of a list is all or nothing: half a block is not a block.
      if (!read || !read.whole) return { value: out, whole: false };
      out.push(read.value);
    }
  };

  const value = (): Read => {
    space();
    const ch = text[i];
    if (ch === undefined) return null;
    if (ch === '"') { const s = string(); return s === null ? null : { value: s, whole: true }; }
    if (ch === "{") return object();
    if (ch === "[") return array();
    const m = /^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 40));
    // At the very end it may still be growing: 12 could become 120.
    if (!m || i + m[0].length >= text.length) return null;
    i += m[0].length;
    return { value: JSON.parse(m[0]) as unknown, whole: true };
  };

  return value()?.value;
}
