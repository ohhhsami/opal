import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { parseMarkdown, toMarkdown } from "../src/render/rich-markdown.ts";

const round = (text: string) => toMarkdown(parseMarkdown(text));
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const t = (text: string, ...marks: string[]): JSONContent => (marks.length ? { type: "text", text, marks: marks.map((type) => ({ type })) } : { type: "text", text });

describe("reading Markdown", () => {
  it("makes an empty paragraph from nothing", () => {
    expect(parseMarkdown("")).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
    expect(toMarkdown(parseMarkdown(""))).toBe("");
  });
  it("reads marks", () => {
    expect(parseMarkdown("a **b** *c* `d` ~~e~~").content).toEqual([p(t("a "), t("b", "bold"), t(" "), t("c", "italic"), t(" "), t("d", "code"), t(" "), t("e", "strike"))]);
    expect(parseMarkdown("***x***").content).toEqual([p(t("x", "bold", "italic"))]);
  });
  it("keeps a lone sign as text", () => {
    expect(parseMarkdown("2 * 3").content).toEqual([p(t("2 "), t("*"), t(" 3"))]);
    expect(round("2 * 3")).toBe("2 \\* 3");
  });
  it("reads links and refuses unsafe ones", () => {
    expect(parseMarkdown("[Egg](https://egg.test/a)").content).toEqual([p({ type: "text", text: "Egg", marks: [{ type: "link", attrs: { href: "https://egg.test/a" } }] })]);
    expect(parseMarkdown("[x](javascript:alert)").content).toEqual([p(t("[x](javascript:alert)"))]);
  });
  it("reads blocks", () => {
    const doc = parseMarkdown("# One\n\ntext\nmore\n\n- a\n- b\n  - c\n\n1. x\n2. y\n\n> q\n\n```ts\nconst a = 1;\n```\n\n---");
    expect(doc.content!.map((n) => n.type)).toEqual(["heading", "paragraph", "bulletList", "orderedList", "blockquote", "codeBlock", "horizontalRule"]);
    expect(doc.content![1]).toEqual(p(t("text"), { type: "hardBreak" }, t("more")));
    expect(doc.content![2]!.content![1]!.content!.map((n) => n.type)).toEqual(["paragraph", "bulletList"]);
    expect(doc.content![5]).toEqual({ type: "codeBlock", attrs: { language: "ts" }, content: [t("const a = 1;")] });
  });
});

describe("round trips", () => {
  const same = [
    "plain",
    "one\n\ntwo",
    "line\nbreak",
    "# H1\n\n## H2\n\n### H3",
    "**bold** and *italic* and ***both*** and ~~gone~~",
    "*a**b***",
    "`code` and ``a`b`` and `` `x` ``",
    "[a **b**](https://egg.test/x) c",
    "- a\n- b\n  - c\n  - d\n- e",
    "1. a\n2. b",
    "3. a\n4. b",
    "- a\n\n  second paragraph\n- b",
    "> quoted\n>\n> more",
    "```js\nlet a;\n\nlet b;\n```",
    "- a\n\n  ```\n  code\n  ```",
    "before\n\n---\n\nafter",
    "1\\. not a list",
    "\\# not a heading",
    "\\- not a bullet",
    "\\> not a quote",
    "stars \\* and \\[brackets\\] and back\\\\slash",
  ];
  for (const text of same) it(JSON.stringify(text), () => expect(round(text)).toBe(text));

  it("settles after one pass", () => {
    for (const text of ["* a\n* b", "+ a", "#### deep", "a\n- b", "__x__ _y_", "- [ ] box", "text *open", "1) x", "| a | b |"]) {
      const once = round(text);
      expect(round(once)).toBe(once);
    }
  });
});

describe("writing Markdown", () => {
  it("guards text that looks like a block", () => {
    const doc = { type: "doc", content: [p(t("- not a list")), p(t("12. nor this")), p(t("# nor this")), p(t("a"), { type: "hardBreak" }, t("> b"))] };
    const text = toMarkdown(doc);
    expect(text).toBe("\\- not a list\n\n12\\. nor this\n\n\\# nor this\n\na\n\\> b");
    expect(parseMarkdown(text)).toEqual(doc);
  });
  it("drops empty paragraphs", () => {
    expect(toMarkdown({ type: "doc", content: [{ type: "paragraph" }, p(t("a")), { type: "paragraph" }, p(t("b")), { type: "paragraph" }] })).toBe("a\n\nb");
  });
  it("closes marks in order when they overlap", () => {
    const doc = { type: "doc", content: [p(t("a", "bold"), t("b", "bold", "italic"), t("c", "italic"))] };
    expect(parseMarkdown(toMarkdown(doc))).toEqual(doc);
  });
  it("keeps an empty list item", () => {
    const doc = { type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [p(t("a"))] }, { type: "listItem", content: [{ type: "paragraph" }] }] }] };
    expect(toMarkdown(doc)).toBe("- a\n-");
    expect(parseMarkdown("- a\n-")).toEqual(doc);
  });
});
