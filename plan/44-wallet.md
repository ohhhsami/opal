# 44 Wallet

What this file decides: a hatchling paying at a shop with a card the owner keeps topped up. Serves E1, E8 and E16 in [00-brief.md](00-brief.md). The machine and its browser are in [09-cloud-halves.md](09-cloud-halves.md).

Decided by the owner on 2026-12-04: a prepaid or virtual card the owner tops up, so its balance is the most that can ever go.

## The card

- Settings, Wallet, Add card: number, expiry, security code, name on card, postcode, currency, the most per purchase, the most per month. The form's own label says what card: "Prepaid or virtual card".
- Checked before it leaves the page: the number by its check digit, an expiry not past, limits above zero.
- It goes once to the owner's worker and is sealed in the Hub, in a store of its own with its own seal name. It is not in the vault, so no hatchling can list or name it. This Mac keeps nothing.
- The row shows the brand and last four, the limits, this month's total, and the latest payments. Remove forgets the card. The list of payments stays.

## Paying

1. The hatchling reaches the shop's checkout in its browser, with the card form on screen.
2. It runs `egg-pay <amount> <currency> "<shop>" "<what>"`.
3. The worker checks: a card is there, the currency is the card's, the amount is within one purchase and within what is left this month.
4. A card: `Pay 23.50 EUR at Shop`, with what is bought. Once or Deny. Never Always, wherever it is answered.
5. On Once, the worker opens the card and hands it to a program in the machine on its input (never its command line, a file or a log). The program attaches to the browser and types it into the checkout's fields, in the page or in a payment provider's frame. It prints which fields it filled, never their values.
6. The hatchling checks the total on the page against what was approved, and places the order. A different total: it stops and says so.

- A yes is spent by the fill it was raised for.
- The amount counts toward the month when the card is typed in, so a fill that is never submitted still counts. The owner sees it in the list.
- A bank's own check (3-D Secure) reaches the owner's phone, as when they shop. The hatchling asks the owner with `egg-approve` to take over the screen if the page waits for a code.

## What this guards, and what it does not

- The number is never in a brief, a file, a log, a command line, the vault or a run's words.
- Once typed, it is in the page, and a run's browser tools could read it there. The prepaid balance, the two limits and the issuer's own controls bound that. That is why the card is prepaid, and why Settings says so.
- A hostile page cannot make a hatchling pay: every payment waits for the owner's yes on its amount and shop.

## Not done

- Agent payment schemes, where an agent pays without a card in the page (Stripe, Visa, Mastercard, Google each have one). They work only at shops that accept them. To be checked before the next step.
- Refunds, receipts as records, several cards.

## Built

Built on 2026-12-04. The Hub's `Wallet` and its store (`apps/cloud/src/wallet/`), the run's side (`apps/cloud/src/inside-pay.ts`), `egg-pay`, `egg-card.mjs` in the machine, cards answered Once or Deny in the app and in chats, and Settings, Wallet. Proven by tests (`apps/cloud/test/wallet.test.ts`), by `egg-card.mjs` against a real Chrome on the owner's Mac (`EGG_BROWSER_TEST=1`, `apps/cloud/test/card.browser.test.ts`: a plain form, a provider's fields in frames of another origin, month and year lists, no form), and in the Browser pane against a stand-in cloud. Not proven: a real shop's checkout, a bank's own check, the deployed worker.

