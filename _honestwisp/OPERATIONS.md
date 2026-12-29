# Running HonestWISP

Started December 29, 2026. Claude runs the product, support drafts, marketing drafts and weekly review. The owner holds the accounts, approves spending, and approves anything sent to people outside.

## The bet

Form W-12 has every paid preparer acknowledge that the law requires a written information security plan. The IRS counted 908,973 people with a 2026 PTIN on December 1, 2026. Other sellers prove that people pay: about $29 to $39 for blank templates, $149 a year for one questionnaire tool, and $550 to $999 for done-for-you service (search results, December 29, 2026).

What could sink it:

- The IRS sample plan, Publication 5708, is free.
- WISP Builder, PlainWarden, WISPWolf and Finchum already sell questionnaire tools. WISP Builder has a page for National Association of Tax Professionals members.
- We start with no audience, no reviews and no search ranking.

Our difference is the honest plan: gaps are dated instead of hidden, and answers never leave the computer. That is a reason to choose us, not a barrier to being copied.

## Numbers

| | |
| --- | --- |
| Price | $79.00 |
| Stripe fee (2.9% + $0.30) | $2.59 |
| Kept per sale | $76.41 |
| Domain | $11.90 a year |
| Vercel Pro | $20 a month |
| Spending cap through April 15, 2027 | $300 |
| Sales needed to cover the full cap | 4 |

Income tax, sales tax and any company registration cost are not included.

## Launch, in order

Owner:

1. Reconnect Stripe in claude.ai connector settings.
2. Choose the seller name and a support email address to show publicly.
3. Move Vercel to Pro, set a spend limit, and buy honestwisp.com ($11.90).
4. Read the sample plan and the terms page. A one-hour attorney review is worth the money before the first $1,000 of sales.

Claude, after that:

0. Move the code to a private repository. This one is public, so anyone can read the product and this plan.
1. Create the $79 product and payment link. Set its after-payment page to `https://honestwisp.com/?session_id={CHECKOUT_SESSION_ID}`.
2. Create the Vercel project with root folder `_honestwisp` and add the settings in the README.
3. Buy once with a real card, download the plan, open it in Word, then refund it and confirm that the refunded session no longer unlocks.
4. Start the weekly review.

## Finding customers

Test one channel at a time so the result means something. Record every test in the log below.

| Order | Channel | Cost | Stop when |
| --- | --- | --- | --- |
| 1 | Personal emails to 30 service bureaus and tax software resellers, offering 10 plans for $390 | $0 | 30 sent, no replies after two follow-up weeks |
| 2 | Search ads on exact phrases such as "WISP template for tax preparers" | up to $100 | $100 spent, no sale |
| 3 | Postcards to preparers in the public IRS PTIN list | up to $90 (100 cards at $0.90 or less) | 100 cards, no sale |

Resellers come first because one yes reaches many preparers and costs nothing. Postcards come last because they are hard to make pay: at $0.90 a card, 1.2% of recipients must buy just to break even.

The list is free on irs.gov, split by state, and was last updated August 14, 2026. It has names, business names, postal addresses, phone numbers and some websites, but no email addresses. In the Wyoming file, 100% of the 1,243 rows had an address, 89% a phone number and 35% a website.

Rules for all of it: no invented customers, reviews or deadlines. No suggestion that the IRS or FTC sent, approved or requires *this* product. Every marketing email names the seller, gives a postal address and has a way to opt out. No bulk email.

### Email to a service bureau

> Subject: WISPs for the preparers you support
>
> Hi [first name],
>
> The current W-12 has preparers acknowledge that they're legally required to have a written information security plan. If your offices ask you for one, I'd like to offer an easier answer than the 5708 sample.
>
> HonestWISP asks about the office and builds the plan in Word. If something isn't in place, such as MFA on email, the plan says so and gives it a due date, so nobody signs a false statement. Client details stay on the preparer's own computer.
>
> It's $79 per firm, or $390 for 10. The check is free if you want to try it: honestwisp.com
>
> Would this be useful to your offices this season?
>
> [name, business name, postal address]
> If you'd rather not hear from me, reply "no thanks" and I won't write again.

### Postcard

> **You ticked Line 11. Is the plan written?**
> The PTIN form has you acknowledge that the law requires a written information security plan. Check your office for free at honestwisp.com. It shows what's missing and how to fix it. The finished plan is $79.
> *Private company. Not affiliated with the IRS or FTC.*

## Weekly review

1. Stripe: sales, refunds, disputes. Compare with visits, checks completed and plans downloaded.
2. Support inbox: draft replies the same day. Refund any request within 30 days without argument.
3. Rule watch: 16 CFR Part 314, IRS Publications 5708 and 4557, Form W-12. If anything changed, update `src/`, the tests and `RULE_REVIEWED`, and tell current customers.
4. Reproduce and fix any reported error in the plan before other work. A wrong statement in a customer's plan is the worst failure this business can have.
5. Send the owner five lines: money in, money out, what was tried, what happened, what's next.

## Stop rules

Set before launch so that hope doesn't move them.

- **February 15, 2027:** no sale, with at least 200 visits: change the offer or price once. Fewer than 200 visits means that the channel failed, not the product.
- **April 15, 2027:** fewer than 4 sales in total: shut down, cancel Vercel Pro, keep the site as a free check.
- **Any time:** $300 spent. No more without new approval from the owner.

## Log

| Date | What | Result |
| --- | --- | --- |
| 2026-12-29 | Built the product. Considered and dropped public-record lead lists: many near-identical sellers at around $2 per 1,000 rows | Ready for launch steps |
| 2026-12-29 | Checked the plan against 16 CFR 314.2, 314.4 and 314.6, Form W-12 (Rev. October 2026) and IRS breach guidance | Added a missing rule: unauthorized access is presumed to be acquisition. Five smaller additions |
