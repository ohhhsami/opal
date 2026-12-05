# Personal workspace staging acceptance

5 December 2026. The personal workspace opens from the rail tab with the owner’s name (**You** before a name is available). Module overviews and pages remain in the rail. Each personal destination appears with qualifying content or an explicit pin. [Desktop gallery](staging-desktop.webp) · [Narrow gallery in dark mode](staging-mobile.webp) · [Curios board](curios-staging.webp) · [Private feedback](curios-feedback.webp) · [Calendar views](view-switches.webp)

## Layout decisions

| Destination | Layout |
|---|---|
| Calendar | Agenda pairs a date picker with appointments. Day, 3 days and Week lay out timed appointments by duration, with separate lanes for overlapping bookings. Month shows up to three titles and opens the full day from the remaining count. Narrow cells show the total. |
| My Tasks and Lists | Task time groups can be selected directly. Search covers all pages. Cards show list progress and item previews. Checking an item updates its linked task. |
| Inbox and Waiting | Selecting a sender opens a desktop reading pane or a narrow-screen sheet. Waiting shows the outside party and due date for an outstanding obligation. |
| Passes | A dated ticket opens its original document or code. |
| Folders | A mixed collection of native files, pages and records can be browsed as tiles or rows. |
| Curios | Each image keeps its source proportions, including portrait fashion photography. The image and title link to the original. Shop cards show the merchant and its quoted currency. Like, Dislike and Note are on each card. Rated reopens previous feedback. |

Live uses Opal’s floating notification surface. The compact card shows the last update and an activity title. Hide collapses it to the bell. On a narrow screen the bell carries the activity.

## Checks

| Area | Observed in staging |
|---|---|
| Sources and recurrence | Checked existing and newly added collections, ownership, rename, edits, undo and rebuild. Verified DST, a skipped or moved occurrence and a list check shared with a recurring task. Revoking the mapped credential field removed the pass from the view and search. |
| Folders | Filed a page, PDF and record together. Verified multiple placements, owner moves winning over helper filing, literal-folder import, reopen, breadcrumbs and Back. In the desktop, verified exact pointer placement after reload and after switching to List and back. Changed file and folder icons, moved the file into its folder, set and cleared a per-folder background, and created nested folders, text files and uploads in Unfiled, All items and module locations. Verified loose initial placement with a clear center, and the Website, PDF, spreadsheet, Markdown and image icons from five uploaded files. [Desktop screenshot](folder-desktop.webp) |
| Correspondence | Replayed three external messages out of order. Checked exact promise fulfilment, persisted read state, original reply routing, account boundaries and outbound-only exclusion. A real scoped virtual computer returned the synthetic booking reference BK-1042 to its local conversation. The deployed Worker's receipt endpoint returned 404. The new endpoint and the Mac-asleep replay were verified with the staging Worker and daemon tests. End-to-end receipt delivery from an external provider still requires the Worker release. |
| Live | Checked freshness, local midnight, duplicate and late updates, terminal replay and offline dismissal. An expired notification left the delivery outstanding. |
| Curios | Followed Japanese prints from the starter board, fetched products and original images from the Art Institute of Chicago Shop and matched illustrated Guardian stories. Checked Shop prices against source currency, saving, unfollowing, offline retention, stale price removal and withdrawal when a mapped workspace field is hidden. Saved a like with a specific reason, changed it to a dislike, edited the note and cleared the feedback. Verified that the disliked find left For you and remained in Rated. Saved a standalone note, reloaded the workspace and reopened it from Rated. A 740 × 925 fashion photo rendered at 203 × 254 on desktop and 142 × 178 on a phone. |
| Populated workspace | Exercised 27 lists, 81 tasks, 27 conversations, 19 promises, 20 passes, 17 folders and 30 Curios finds. Found items beyond the first page. Read all 85 messages in one conversation. Checked 11 appointments in one day and verified every visible Month event stayed within its cell. Counted seven distinct event accents in both Week and Month in light and dark themes. [Week appearance](calendar-studio.webp) |
| Browser | Captured all eight destinations at 1440 × 900 and 390 × 844 in light and dark modes. Checked 192 layouts and interactions across widths from 320 to 1440 pixels, including unobstructed Calendar controls at 700 pixels. Verified source Back, original PDF, thread read, checklist action, keyboard calendar switch, source correction, offline recovery and Live dismissal through the built application. |
| Automated suites | 1,357 repository tests and 439 cloud tests passed. Nine cloud tests were skipped. |
| Performance | On 10,000 records including 1,000 qualifying tasks, initial indexing and query took 370 ms. The warm query took 6 ms. One changed record took 0.49 ms to index. In headless Chromium, an individual committed change appeared in 33 ms in the default room and 88 ms in the flat shell. These are individual observations on this machine. |

The interest-picker artwork is from The Met’s public-domain collection. [Hokusai](https://www.metmuseum.org/art/collection/search/45434) · [Cézanne](https://www.metmuseum.org/art/collection/search/435882) · [Van Gogh](https://www.metmuseum.org/art/collection/search/436535)
