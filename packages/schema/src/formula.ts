// Egg's small expression language for formula fields. No code: numbers, text, field names in braces,
// arithmetic, comparisons and a fixed set of functions.
import { parseDate } from "./dates.ts";
import { toNumber, toText } from "./convert.ts";

type Node =
  | { t: "num"; v: number } | { t: "str"; v: string } | { t: "ref"; name: string }
  | { t: "un"; op: string; a: Node } | { t: "bin"; op: string; a: Node; b: Node }
  | { t: "call"; fn: string; args: Node[] };

const FUNCTIONS: Record<string, (args: unknown[]) => unknown> = {
  if: ([c, a, b]) => (truthy(c) ? a : b),
  round: ([n, d]) => { const p = 10 ** (toNumber(d) ?? 0); return Math.round((toNumber(n) ?? 0) * p) / p; },
  abs: ([n]) => Math.abs(toNumber(n) ?? 0),
  min: (a) => Math.min(...a.map((x) => toNumber(x) ?? 0)),
  max: (a) => Math.max(...a.map((x) => toNumber(x) ?? 0)),
  sum: (a) => a.reduce<number>((s, x) => s + (toNumber(x) ?? 0), 0),
  concat: (a) => a.map(toText).join(""),
  len: ([s]) => (Array.isArray(s) ? s.length : toText(s).length),
  empty: ([v]) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0),
  today: () => new Date().toISOString().slice(0, 10),
  days: ([a, b]) => { const x = parseDate(a), y = parseDate(b); return x && y ? Math.round((y.getTime() - x.getTime()) / 86400000) : null; },
  lower: ([s]) => toText(s).toLowerCase(),
  upper: ([s]) => toText(s).toUpperCase(),
};
export const FORMULA_FUNCTIONS = Object.keys(FUNCTIONS);

const truthy = (v: unknown) => !(v === false || v === null || v === undefined || v === 0 || v === "");

function tokenize(src: string): string[] {
  const tokens: string[] = [];
  const re = /\s*(\d+\.?\d*|"[^"]*"|'[^']*'|\{[^}]+\}|[A-Za-z_][A-Za-z0-9_]*|<=|>=|!=|==|[-+*/()<>,=&|!])/y;
  let m: RegExpExecArray | null;
  let at = 0;
  while (at < src.length) {
    re.lastIndex = at;
    if (!(m = re.exec(src))) {
      if (/^\s*$/.test(src.slice(at))) break;
      throw new Error(`unexpected "${src.slice(at, at + 8)}"`);
    }
    tokens.push(m[1]!);
    at = re.lastIndex;
  }
  return tokens;
}

const PRECEDENCE: Record<string, number> = { "|": 1, "&": 2, "=": 3, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6 };

export function parseFormula(src: string): Node {
  const tokens = tokenize(src);
  let i = 0;
  const primary = (): Node => {
    const tok = tokens[i++];
    if (tok === undefined) throw new Error("unexpected end");
    if (tok === "(") { const e = expr(0); if (tokens[i++] !== ")") throw new Error("missing )"); return e; }
    if (tok === "-" || tok === "!") return { t: "un", op: tok, a: primary() };
    if (/^\d/.test(tok)) return { t: "num", v: Number(tok) };
    if (/^["']/.test(tok)) return { t: "str", v: tok.slice(1, -1) };
    if (tok.startsWith("{")) return { t: "ref", name: tok.slice(1, -1).trim() };
    if (/^[A-Za-z_]/.test(tok)) {
      if (tokens[i] === "(") {
        i++;
        const args: Node[] = [];
        if (tokens[i] !== ")") { do args.push(expr(0)); while (tokens[i] === "," && ++i); }
        if (tokens[i++] !== ")") throw new Error("missing )");
        if (!(tok.toLowerCase() in FUNCTIONS)) throw new Error(`unknown function ${tok}`);
        return { t: "call", fn: tok.toLowerCase(), args };
      }
      return { t: "ref", name: tok };
    }
    throw new Error(`unexpected "${tok}"`);
  };
  const expr = (min: number): Node => {
    let left = primary();
    for (;;) {
      const op = tokens[i];
      const p = op ? PRECEDENCE[op] : undefined;
      if (!op || p === undefined || p < min) return left;
      i++;
      left = { t: "bin", op, a: left, b: expr(p + 1) };
    }
  };
  const tree = expr(0);
  if (i < tokens.length) throw new Error(`unexpected "${tokens[i]}"`);
  return tree;
}

/** Field names or ids a formula refers to. */
export function formulaRefs(src: string): string[] {
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.t === "ref") out.push(n.name);
    else if (n.t === "un") walk(n.a);
    else if (n.t === "bin") { walk(n.a); walk(n.b); }
    else if (n.t === "call") n.args.forEach(walk);
  };
  walk(parseFormula(src));
  return out;
}

export function evalFormula(src: string, lookup: (ref: string) => unknown): unknown {
  const run = (n: Node): unknown => {
    switch (n.t) {
      case "num": case "str": return n.v;
      case "ref": return lookup(n.name);
      case "un": return n.op === "-" ? -(toNumber(run(n.a)) ?? 0) : !truthy(run(n.a));
      case "call": return FUNCTIONS[n.fn]!(n.args.map(run));
      case "bin": {
        const a = run(n.a), b = run(n.b);
        const x = toNumber(a), y = toNumber(b);
        switch (n.op) {
          case "+": return x !== null && y !== null ? x + y : toText(a) + toText(b);
          case "-": return (x ?? 0) - (y ?? 0);
          case "*": return (x ?? 0) * (y ?? 0);
          case "/": return y ? (x ?? 0) / y : null;
          case "=": case "==": return toText(a) === toText(b);
          case "!=": return toText(a) !== toText(b);
          case "<": return x !== null && y !== null ? x < y : toText(a) < toText(b);
          case ">": return x !== null && y !== null ? x > y : toText(a) > toText(b);
          case "<=": return x !== null && y !== null ? x <= y : toText(a) <= toText(b);
          case ">=": return x !== null && y !== null ? x >= y : toText(a) >= toText(b);
          case "&": return truthy(a) && truthy(b);
          case "|": return truthy(a) || truthy(b);
        }
      }
    }
    return null;
  };
  try { return run(parseFormula(src)); } catch { return null; }
}
