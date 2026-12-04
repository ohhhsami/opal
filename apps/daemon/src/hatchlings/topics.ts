// A bus call brings its own topic labels. An automatic keeper can get labels from its module without a model turn.
import type { Definition, Hatchling } from "@egg/schema";

const TOPICS = [
  ["finance", "money", "budget"],
  ["meal plan", "food plan", "menu"],
  ["fitness", "exercise", "workout"],
  ["travel", "trip", "journey"],
  ["health", "wellness", "wellbeing"],
  ["shopping", "buying", "purchases"],
  ["inventory", "stock", "supplies"],
  ["schedule", "calendar", "agenda"],
  ["journal", "diary", "log"],
  ["research", "study", "investigation"],
];

export function helperTopics(h: Hatchling, def: Definition, suggested: readonly string[]): string[] {
  const labels = suggested.map((topic) => topic.trim()).filter(Boolean);
  if (!labels.length) {
    const module = def.egg.modules.find((m) => m.id === h.module)?.name;
    const job = h.job.split(/[:.!?]/, 1)[0]!
      .replace(/^(?:(?:help with|look after|keep track of|take care of|analy[sz]e|build|check|find|keep|manage|organize|organise|plan|review|study|tidy|track|update|the|my|our|a|an)\s+)+/i, "")
      .replace(/\s+(?:clean|current|daily|tidy|up to date|weekly)$/i, "");
    labels.push(module ?? job);
  }
  const key = (label: string) => label.toLowerCase().replace(/[-_\s]+/g, " ");
  const related = TOPICS.find((group) => group.includes(key(labels[0]!))) ?? [];
  return [...new Map([...labels, ...related].map((label) => [key(label), label])).values()].slice(0, 3);
}
