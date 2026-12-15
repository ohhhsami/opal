# 44 Wallet

What this file decides: an assistant paying at a shop with one of the cards the owner keeps topped up. Serves E1, E8 and E16 in [00-brief.md](00-brief.md). The machine and its browser are in [09-cloud-halves.md](09-cloud-halves.md).

What the assistant may do here alone, must ask about or may never do is its access row "Pay" ([56-helper-charter.md](56-helper-charter.md)).

Decided by the owner on 2026-12-04: prepaid or virtual cards the owner tops up, so each balance is the most that can ever go. Several cards, each with an optional note on what it is for.

Which card, the owner's rule of 2026-12-06: only one from a separate account made for Opal alone, a virtual card for preference, and never a card of the owner's personal account. The form says so above its fields. In setup, the same rule (`CARD_RULE`) is behind the card row’s information button, shown on hover, focus or tap ([48-onboarding.md](48-onboarding.md); the owner, 2026-12-15, E16). Opal cannot check it: an issuer does not say whose account a number is on.

## The cards

Signed-in shared copies have Wallet ([50-shared-reach.md](50-shared-reach.md), owner, 2026-12-15, E8, E16). On the shared worker the form omits the security code and the worker discards any supplied code before sealing. After approval, the helper fills the other fields. If the shop needs a security code the owner takes over the screen and enters it at checkout. The security code steps below apply to personal deployments.

- Settings, Wallet, Add card: number, expiry, security code, name on card, postcode, what it is for (optional, like "groceries, travel"), currency, the most per purchase, the most per month. The form's own label is the rule above.
- The form, changed by the owner on 2026-12-06: a label over every field. The number is grouped as printed (4-6-5 for Amex) with its brand at the end of the field; the expiry adds its slash; the security code is as long as the brand's (4 for Amex). A wrong number, a past expiry or a month below one purchase shows under its field once the owner leaves it, and Add waits until all is right. What it is for has chips: Groceries, Travel, Subscriptions, Online shopping. Currency is a list of every currency by name, this Mac's region's first. Amounts take a comma or a point and show the currency's sign at the end.
- Up to 8 cards. Two with the same last four are refused, since a run names a card by them.
- Checked before it leaves the page: the number by its check digit, an expiry not past, limits above zero.
- Each goes once to the connected worker and is sealed in the Hub under a seal name of its own, in a store of its own. It is not in the vault, so no assistant can list or name it. This Mac keeps nothing.
- The row lists each card: brand and last four, its note ("Anything" without one), this month's total of its limit, and Change. Change edits the note and limits without typing the card again, or removes it. Below, the latest payments, each with its card. A removed card's payments stay.
- Each card has its own limits and its own month.

## Paying

1. The assistant reaches the shop's checkout in its browser, with the card form on screen.
2. It runs `egg-pay <amount> <currency> "<shop>" "<what>"`, with `--card <last four>` when there are several cards. Its brief lists the cards with their notes, and it picks the one whose note fits. Without `--card` and with several, it is told the list and asked to name one.
3. The worker checks: the card is there, the currency is that card's, the amount is within its one purchase and within what is left on it this month.
4. An approval card: `Pay 23.50 EUR at Shop with Visa 4242`, with what is bought. Once or Deny. Never Always, wherever it is answered.
5. On Once, the worker opens the card and hands it to a program in the machine on its input (never its command line, a file or a log). The program attaches to the browser and types it into the checkout's fields, as the next section says. It prints which fields it filled, never their values.
6. The assistant checks the total on the page against what was approved, and places the order. A different total: it stops and says so.

- A yes is for one payment. It carries the card through every try of that fill, and nothing else.
- The amount counts toward the month from when the card's number and expiry are in the page, so a fill that is never submitted still counts. The owner sees it in the list.
- Only the wallet's cards pay, and only they are seen. A card, account or wallet a shop keeps for the owner is never picked, named, remembered or offered: at checkout the assistant picks a new card for `egg-pay` to type. Its brief says so, and a check backs it (`otherCards`): a card ending that is not the wallet's refuses the cloud's `egg-approve`, `egg-propose` and `egg-remember`, refuses Opal's questions and offers to the owner, and drops a memory line from the next brief.
- A bank's own check (3-D Secure) reaches the owner's phone, as when they shop. The assistant asks the owner with `egg-approve` to take over the screen if the page waits for a code.

## Typing the card

Decided on 2026-12-06, after a helper with the owner's yes found no box on a shop's form, spent the yes, and said there was no card. A shop may build its form any way, so the card goes in by three ways, each one wider than the last, and every one is checked.

- **Before the owner is asked**, the program looks at the open pages (`--check`). With no box for a card number, the owner is not asked: the assistant is told to open the form.
- **By the markup.** Fields that say what they are (`autocomplete`, names), in the page or in a provider's frames. Every window's pages are looked at, the newest first.
- **By the words a person reads** (`egg-card-labels.mjs`): a field's label, its `aria-label`, its placeholder, then the nearest short words before it, also inside shadow roots. Another card's words (gift, voucher) name nothing.
- **By pointing.** Where neither finds a box, the assistant clicks into the box and runs the same command with `--into number|expiry|month|year|code|name`. That one part is typed into the box with the caret, through frames and shadow roots. This works on any page a person could type in, in any language.
- One "Expiry" over two boxes, two lists or two boxes with room for two characters, is the month and then the year.
- A clicked box is refused when it is plainly for something else: it cannot be typed in, it is a list and the part is no date, its type or `autocomplete` is an email, a password or a code, or its own words name another part of the card, a search, an email or a gift card. Words the program cannot read pass: that is what pointing is for.
- Every value typed is read back from its box. The program's last line names the parts that went in (`parts:`), never a value. It ends 3 when nothing was typed and 4 when some was.
- The worker keeps the parts that are in, for each yes. A card is whole with its number, its expiry (as one, or month and year) and its code.
- **Nothing typed:** the payment is as it was before the try, the yes still holds, the month is untouched.
- **Some typed:** the same yes carries the rest, box by box. The wallet opens the card again for the same fill for 30 minutes (`FILL_MS`). The owner never gets a second card for it.
- **It ends:** after three tries in a row that add nothing, or twelve in all. The assistant then says "I could not type the card on Shop's page, so nothing was paid", never that there is no card.
- **What counts:** with the number and expiry in the page a card can pay where no code is asked, so from then the payment counts, whatever follows. Before that a fill that ends does not count, and one still open when its run ends fails (`closePays`).
- The owner does not type a card into the machine by hand: the ledger would not know of it.

## What this guards, and what it does not

- The number is never in a brief, a file, a log, a command line, the vault or a run's words.
- Once typed, it is in the page, and a run's browser tools could read it there. The prepaid balance, the two limits and the issuer's own controls bound that. That is why the card is prepaid, and why Settings says so.
- A hostile page cannot make an assistant pay: every payment waits for the owner's yes on its amount and shop.
- A page that fools an assistant can get the card typed into a box of its own, by its labels or by a click. The yes, the limits and the prepaid balance bound that too. The worker does not check that the open page is the shop named on the card.
- A box that hides what is typed from the page's own script cannot be read back: that part counts as not typed.

## Not done

- Agent payment schemes, where an agent pays without a card in the page (Stripe, Visa, Mastercard, Google each have one). They work only at shops that accept them. To be checked before the next step.
- Refunds, receipts as records.
- The worker choosing the card itself from the notes: the run chooses, and the owner sees which on the approval card.

## Built

Built on 2026-12-04. The Hub's `Wallet` and its store (`apps/cloud/src/wallet/`), the run's side (`apps/cloud/src/inside-pay.ts`), `egg-pay`, `egg-card.mjs` in the machine, cards answered Once or Deny in the app and in chats, and Settings, Wallet. Several cards with notes added the same day. Proven by tests (`apps/cloud/test/wallet.test.ts`, and the brief's list in `apps/cloud/test/run.test.ts`), by `egg-card.mjs` against a real Chrome on the owner's Mac (`EGG_BROWSER_TEST=1`, `apps/cloud/test/card.browser.test.ts`: a plain form, a provider's fields in frames of another origin, month and year lists, no form), and in the Browser pane against a stand-in cloud. Typing by words, by pointing, split expiries, the parts kept per yes and the rules on what counts were built on 2026-12-06, and proven by the same two test files: forms named only by the words beside them, labels in rows, shadow roots, one expiry over two boxes and two lists, a page that names nothing typed box by box, a clicked box in a frame of another origin, boxes for something else refused, a second window. Not proven: a real shop's checkout, a bank's own check, the deployed worker.

