import type { ChartKind } from "@egg/schema";
import type { ChartGroup } from "../../../../packages/blocks/src/render/layouts/chart-data.ts";

const tones: Record<string, string> = { Groceries: "violet", Dining: "blue", Home: "red", Transit: "amber", Books: "green" };
const groups = (entries: [string, number][]): ChartGroup[] =>
  entries.map(([label, value]) => ({ key: label, label, value, tone: tones[label] }));

export const categories = groups([["Groceries", 310], ["Dining", 204], ["Home", 139], ["Transit", 114], ["Books", 46]]);
export const october = groups([["Groceries", 235], ["Dining", 175], ["Home", 164], ["Transit", 141], ["Books", 34]]);
const days = [1, 2, 3, 5, 6, 9, 10, 12, 13, 14, 16, 18, 19, 20, 21, 23, 25, 27, 28, 30];
const net = [98, 24, 36, 8, 72, 36, 90, -24, 61, 10, 83, 94, 38, 50, 23, 32, 7, 30, 16, 29];
const daily = days.map((day, i) => ({ key: "2026-11-" + String(day).padStart(2, "0"), label: "Nov " + day, value: net[i] }));
const caps = groups([["Nov 1", 720], ["Nov 8", 720], ["Nov 15", 825], ["Nov 22", 825], ["Nov 29", 900]]);
const purchaseSizes = [8, 12, 14, 14, 18, 19, 21, 22, 24, 28, 29, 34, 38, 48, 68, 96];
const purchases = purchaseSizes.map((value, i) => ({ key: String(i), label: "Purchase " + (i + 1), value }));
const baskets = [8, 14, 18, 27, 24, 41, 45, 39, 59, 63].map((value, i) =>
  ({ key: String(i + 1), label: (i + 1) + (i ? " items" : " item"), value }));

export type SampleKind = ChartKind | "compare";
type Sample = { question: string; data: ChartGroup[]; target?: number; count?: boolean };
export const samples: Record<SampleKind, Sample> = {
  "glass-beads": { question: "Which categories took the largest share?", data: categories },
  "running-total": { question: "Month-to-date spend against a SGD 900 budget", data: daily, target: 900 },
  line: { question: "Daily net spend, including the Nov 12 refund", data: daily },
  area: { question: "Grocery spend across five weeks", data: groups([["Week 1", 52], ["Week 2", 74], ["Week 3", 49], ["Week 4", 81], ["Week 5", 54]]) },
  "calendar-heatmap": { question: "Which dates had the highest net spend?", data: daily },
  step: { question: "When did the approved budget change?", data: caps },
  compare: { question: "Category changes from October to November", data: categories },
  bar: { question: "How much did each category cost?", data: categories },
  "horizontal-bar": { question: "Which categories cost the most?", data: categories },
  dot: { question: "Average price per purchase by category", data: groups([["Groceries", 31], ["Dining", 17], ["Home", 46.33], ["Transit", 6], ["Books", 23]]) },
  lollipop: { question: "Largest single purchase by category", data: groups([["Groceries", 79], ["Dining", 48], ["Home", 94], ["Transit", 18], ["Books", 29]]) },
  flow: { question: "Where did the SGD 813 go?", data: categories },
  donut: { question: "How much of the month went to groceries?", data: categories },
  treemap: { question: "How do categories divide the monthly total?", data: categories },
  pie: { question: "What share went to each category?", data: categories },
  pareto: { question: "How much do the top categories account for?", data: categories },
  waterfall: { question: "How did purchases and a refund add up?", data: groups([["Market", 62], ["Lunch", 18], ["Return", -24], ["Books", 29], ["Fare", 11]]) },
  scatter: { question: "Items per basket (x) and checkout spend (y)", data: baskets },
  histogram: { question: "Number of purchases in each price range", data: purchases },
  funnel: { question: "Purchase requests from proposal to payment", data: groups([["Proposed", 30], ["Approved", 24], ["Ordered", 18], ["Paid", 14]]), count: true },
  radar: { question: "How does spending compare across five categories?", data: categories },
};
export const sections: { title: string; kinds: SampleKind[] }[] = [
  { title: "Shares of spending", kinds: ["glass-beads", "flow", "donut", "treemap", "pie", "pareto"] },
  { title: "Spending over time", kinds: ["running-total", "line", "area", "calendar-heatmap", "step"] },
  { title: "Category comparisons", kinds: ["compare", "bar", "horizontal-bar", "dot", "lollipop"] },
  { title: "Spending patterns", kinds: ["waterfall", "scatter", "histogram", "funnel", "radar"] },
];

export const reading: Record<SampleKind, string> = {
  "glass-beads": "Colour identifies the category. Bead area shows its spend. Select a bead to read its amount and share.",
  flow: "Follow a ribbon from the total to its category. A thicker ribbon carries more spending.",
  donut: "Follow each colour around the ring. Groceries takes SGD 310 of the SGD 813 total.",
  pie: "Compare each slice with the full circle. Groceries and dining together account for about 63% of spending.",
  treemap: "Tile area shows each category’s share. Select a tile to see its amount and percentage.",
  pareto: "The bars rank categories by amount. Read the line on the right axis to see their combined share.",
  "running-total": "Follow the balance up to the budget line. November ends at SGD 813, leaving SGD 87.",
  line: "Each bead marks a recorded day. Read its height against the amount axis. The dip below zero on Nov 12 is a net refund.",
  area: "Follow the upper edge for each week’s grocery spend. The highest week is week four.",
  "calendar-heatmap": "A stronger bead tint means a larger amount. Dates without a bead have no entry. A green ring marks a net refund. Select a date for the exact figure.",
  step: "Each flat stretch holds the approved budget until the next change. The last increase takes it to SGD 900.",
  compare: "The hollow circle marks October and the filled bead marks November. Select a row to see both amounts.",
  bar: "Compare heights from the zero line. Category colours match the gallery key.",
  "horizontal-bar": "Read each category from the left. The longest bar is groceries at SGD 310.",
  dot: "Each bead marks an average purchase. Home has the highest average, even though groceries has the largest monthly total.",
  lollipop: "Read the bead at the end of each stem. Home’s largest purchase was SGD 94.",
  waterfall: "Each purchase starts where the previous balance ended. The return brings the balance down by SGD 24.",
  scatter: "Each bead is a basket. Read across for its item count and up for its checkout total.",
  histogram: "Each bar counts purchases within a price range. Inspect a bar for its boundaries and count.",
  funnel: "Read from proposal to payment. Of the 30 proposed purchases, 14 reached payment.",
  radar: "Each spoke is a category on the same amount scale. Farther from the centre means more spending.",
};
