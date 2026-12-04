// Blocks for what a hatchling delivers: a reading, research, a brief. They carry their content as typed props,
// so a finding is a point with an icon and a tone, never a paragraph (plan/29-delivered-records.md).
import { defineBlock } from "../define.ts";
import { ICONS } from "../icons.ts";
import { items, oneOf, text } from "../props.ts";

const icon = () => oneOf(ICONS as unknown as [string, ...string[]]).optional();
const tone = () => oneOf(["green", "amber", "red", "blue", "violet"]).optional();
const count = (p: Record<string, unknown>, key: string) => (Array.isArray(p[key]) ? (p[key] as unknown[]).length : 0);

defineBlock({ name: "Lead", family: "text", oneLine: "The one or two sentences a delivered page opens with, set large", useWhen: "The gist of a reading, a finding or a brief, before its points", notFor: "Explaining the interface, or anything longer (use Points)",
  props: { text: text({ role: "body", maxWords: 40 }) }, editable: ["text"], rows: 3 });

defineBlock({ name: "Points", family: "text", oneLine: "Findings or suggestions, each a few words with an icon and a tone, and one short line", useWhen: "Anything delivered that would otherwise be a paragraph: what was found, what to do, what to watch",
  notFor: "Records worth tracking (use a collection)",
  props: { items: items({ label: text({ role: "body", maxWords: 8 }), icon: icon(), tone: tone(), text: text({ role: "body", maxWords: 24 }).optional() }, { min: 1, max: 8 }), look: oneOf(["list", "grid"]).optional() },
  editable: ["items"], rows: (p) => Math.max(2, Math.ceil(count(p, "items") * (p.look === "grid" ? 1 : 1.6))) });

defineBlock({ name: "Facts", family: "text", oneLine: "A few named values, set large: a sign, a score, a date, a place", useWhen: "The key figures or names of something delivered, before its points", notFor: "Figures from the workspace's own data (use Stat)",
  props: { items: items({ label: text({ maxWords: 3 }), value: text({ role: "body", maxWords: 6 }), tone: tone() }, { min: 1, max: 6 }) },
  editable: ["items"], rows: (p) => 2 * Math.ceil(count(p, "items") / 3) });
