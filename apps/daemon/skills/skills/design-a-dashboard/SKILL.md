---
name: design-a-dashboard
description: How to lay out a home page or dashboard in a workspace so it fits its panel and shows what matters. Use when building or improving a home page, command centre or summary page.
---

# Design a dashboard

A page is a panel, about 22 rows. It never scrolls.

Row costs: `StatRow` 3, `CollectionView` small 6 / medium 10 / large 14, `QuickAdd` 2, `Chart` small 5 / medium 8, `Heading` 1, `LinkCard` 2. `Columns` costs its tallest child. `Tabs` costs 1 plus its tallest tab.

Start with a compact ASCII wireframe. Put the most important current state and next action where they can be seen immediately. Choose blocks after the wireframe, based on what the user needs to notice or do and what the data supports. A `StatRow`, `CollectionView`, `Chart`, `Leaderboard`, `Todo`, `Callout`, `QuickAdd`, `Calendar`, `Board` or other catalogue block may fit; none is required by default. A dashboard can be a concise action list, a calendar with upcoming items, a triage view, a recent activity feed, or a composition of these.

Rules that the checker enforces: one StatRow per page, no figure shown twice, no view placed twice, labels of three words at most, no text that explains the page.

Keep the first screen useful without opening a tab. Use `Tabs` only for parallel slices or closely related views, never to hide a distinct workflow or primary feature. Give those features their own named pages in the module navigation. Never add a second StatRow.

If Stats help, choose them by asking what the user would check first: things open, due this week or overdue, or money outstanding. If the page is a task list, expose an actual checkbox or done action on each task row. Filters use `within` for dates (`this-week`, `next-7-days`, `past`) and `is` with an option id for selects.
