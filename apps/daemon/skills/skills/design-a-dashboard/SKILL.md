---
name: design-a-dashboard
description: How to lay out a home page or dashboard in an egg so it fits its panel and shows what matters. Use when building or improving a home page, command centre or summary page.
---

# Design a dashboard

A page is a panel, about 22 rows. It never scrolls.

Row costs: `StatRow` 3, `CollectionView` small 6 / medium 10 / large 14, `QuickAdd` 2, `Chart` small 5 / medium 8, `Heading` 1, `LinkCard` 2. `Columns` costs its tallest child. `Tabs` costs 1 plus its tallest tab.

A layout that works:

- `StatRow` with two to four Stats (3 rows). Each Stat binds to a named query in `data` with an `aggregate` and no `group`.
- `Columns` with a medium `CollectionView` on the wide side and a small `Chart` or `Leaderboard` on the other (10 rows).
- `QuickAdd` for the collection added to most often (2 rows).

Rules that the checker enforces: one StatRow per page, no figure shown twice, no view placed twice, labels of three words at most, no text that explains the page.

When there is more than fits, use `Tabs` for parallel things (one tab per collection or per period). Never add a second StatRow.

Choose the Stats by asking what the user would check first thing: counts of things that are open, due this week, or overdue; a sum of money outstanding. Filters use `within` for dates (`this-week`, `next-7-days`, `past`) and `is` with an option id for selects.
