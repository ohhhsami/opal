# Tracking spending with Opal

Open an expense collection and choose **Chart ideas**. Pick a question to ask Opal about those records. To start a tracker, say “Make me a spending page. When I log a purchase, ask for the amount and category, and use today’s date.”

[Open the interactive gallery in staging](http://127.0.0.1:4318/chart-samples.html) to try all 20 chart types and the period comparison. Select a title for the full-size chart and a short reading guide. **Dark mode** lets you inspect the samples against Opal’s night background. The sample key is consistent across the gallery: violet for groceries, blue for dining, red for home, amber for transit and green for books.

[Try Glass beads](http://127.0.0.1:4318/chart-samples.html#glass-beads) to compare amounts by area. Select a bead or its category for the exact amount and share.

An overview using sample expenses in Singapore dollars.

![Opal spending overview with a budget line and category changes](spending-charts.png)

[See the daily spending tab](spending-days.png) for the category flow and calendar.

| Ask Opal | What to look for |
|---|---|
| “Where did my money go this month?” | Follow the thickest ribbon in **Category flow**. Its label gives the category total. The smallest categories share a ribbon when space is tight. |
| “Which days cost the most?” | In **Calendar heatmap**, a glass bead marks a recorded day. Its tint grows stronger with the amount in both appearances. Focus or tap a date for its exact total. No entry and a recorded zero have different labels. Refund days have a green ring. |
| “Plot spending against my monthly budget of 900.” | **Running total** adds daily net expenses in date order. The dashed line marks your budget. A refund brings the total down. |
| “Which categories rose compared with the same days last month?” | **CompareChart** pairs each category across the two periods. The hollow and filled markers show the earlier and current amounts. Tap or focus a row to read them. The signed difference puts the largest increases first. |
| “Which merchants account for most of my spending?” | **Pareto** ranks merchants by amount. Read the line against the percentage axis to see their combined share. |

Keep a chart you use often by promoting its live stage card to a page. Ask Opal to place a period comparison directly on the spending page. In a saved chart view, choose the style from the picker. **Chart settings** lets you change the grouping, switch the measure from record count to total amount, and set a running-total budget.

For a weekly check-in, try “Show this week's category chart and the purchases behind the biggest category.” To log a refund, use the sign convention of your expense collection. Keep currency totals separate. Transfers between your own accounts should stay outside expense totals.

For Opal’s own costs, open **Usage → Paid to date** and choose Day, Week or Month. It accumulates API-key charges. The separate plan figure values subscription use at API rates.
