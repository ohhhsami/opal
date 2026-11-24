---
name: tidy-data
description: How to find and fix untidy data in an egg — duplicates, inconsistent values, empty fields, unused options. Use when asked to clean up, tidy or deduplicate.
---

# Tidy data

Read with `query` (limit 500 per collection). Look for:

- **Duplicates.** Records whose title matches after lowercasing and trimming, or whose email or phone matches. Propose keeping the fuller record: update it with any values only the other has, then delete the other. Put both in one `ops` batch so the user accepts or declines the pair together.
- **Same thing, written differently.** "NYC" and "New York" in a text field. If a field has fewer than about twelve distinct values that repeat, it should be options: say so on a card and leave the change to the user or the first hatchling.
- **Always empty.** A field empty in every record. Report it. Do not remove it.
- **Unused options.** Report them.

One batch per finding, with a `reason` the user will read as the title of the proposal: "Merge 2 records for Dana Lee". Never delete without a matching update that preserves the values. If nothing is wrong, finish with "Nothing to tidy."
