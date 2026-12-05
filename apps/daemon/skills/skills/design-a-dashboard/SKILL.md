---
name: design-a-dashboard
description: How to lay out a home page or dashboard in a workspace so it fits its panel and shows what matters. Use when building or improving a home page, command centre or summary page.
---

# Design a dashboard

A page is a panel, about 22 rows. It never scrolls.

Row costs: `StatRow` 3, `CollectionView` small 6 / medium 10 / large 14, `QuickAdd` 2, `Chart` small 5 / medium 8, `Heading` 1, `LinkCard` 2. `Columns` costs its tallest child. `Tabs` costs 1 plus its tallest tab.

Start with a compact ASCII wireframe. Put the most important current state and next action where they can be seen immediately. Choose blocks after the wireframe, based on what the user needs to notice or do and what the data supports. A `StatRow`, `CollectionView`, `Chart`, `Leaderboard`, `Todo`, `Callout`, `QuickAdd`, `Calendar`, `Board` or other catalogue block may fit; none is required by default. A dashboard can be a concise action list, a calendar with upcoming items, a triage view, a recent activity feed, or a composition of these.

For a Chart, bind a grouped query. For glass beads, use `glass-beads` with nonnegative category totals; each bead’s area represents its amount. Compare categories with bar, horizontal-bar, dot or lollipop. Use line, step or area for an ordered series, waterfall for signed changes, and pie, donut or treemap for shares. Funnel follows stage order. Pareto ranks contributions and shows cumulative share. Radar compares groups on the same scale. Scatter needs numeric group keys. Histogram counts groups by their measured value.

### Spending

Use Opal’s page title, StatRow and labelled Chart blocks (E6, E16). Lead with the figure the owner checks, then give the primary chart more room than its breakdown. Keep another cut of the same data in Tabs when the overview is full. Use the built-in chart finish: diffuse studio light on squircle surfaces, round markers, and the collection’s assigned category colours.

Reuse the expense collection and its currency. Sum signed amounts, treating refunds according to the collection's convention. Exclude internal transfers and separate currencies. Use an owner's budget only when recorded or supplied. Keep an expense QuickAdd near the chart.

| Question | Chart and query |
|---|---|
| Where did it go? | `flow` of category sums for this month. If refunds make a category negative, use horizontal bars for net amounts. |
| Which days were expensive? | `calendar-heatmap` of daily sums grouped by the ISO date field. |
| How much budget is left? | `running-total` of daily sums filtered to this month, with `target` set to the monthly budget. |
| Which categories rose? | `CompareChart` with `data` and `previous` bound to category sums over matching date ranges, and labels for each period. Compare month-to-date with the same elapsed days of the prior month. |

For example, a page can name a query `daily` with `{"collection":"c_expenses","filter":{"all":[{"field":"f_date","within":"this-month"}]},"group":"f_date","aggregate":{"fn":"sum","field":"f_amount"}}`. A matching block is `{"id":"pace","component":"Chart","label":"Month to date","kind":"running-total","data":{"@path":"/data/daily"}}`. Use the actual workspace IDs. For a lasting tracker, keep the chart live and let the owner open the underlying expenses.

Rules that the checker enforces: one StatRow per page, no figure shown twice, no view placed twice, labels of three words at most, no text that explains the page.

Keep the first screen useful without opening a tab. Use `Tabs` only for parallel slices or closely related views, never to hide a distinct workflow or primary feature. Give those features their own named pages in the module navigation. Never add a second StatRow.

If Stats help, choose them by asking what the user would check first: things open, due this week or overdue, or money outstanding. If the page is a task list, expose an actual checkbox or done action on each task row. Filters use `within` for dates (`this-week`, `next-7-days`, `past`) and `is` with an option id for selects.
