# HonestWISP

Builds a Written Information Security Plan (WISP) for a US tax preparer from their answers, as an editable Word file. The free part is a check with a dated fix list. The finished plan costs $79.

The plan never says a safeguard is in place unless the user said so. Anything else is written as an open item with a due date. `test/plan.test.mjs` enforces this for every safeguard.

| Path | What it is |
| --- | --- |
| `src/controls.mjs` | The 22 safeguards: question, plan wording, risk, fix |
| `src/plan.mjs` | Answers to plan blocks. Pure functions |
| `src/docx.mjs` | Plan blocks to Word |
| `src/app.mjs` | The page. Answers stay in the browser |
| `src/licence.mjs`, `api/unlock.mjs` | Paid unlock: Stripe is checked on the server, then a signed key is checked in the browser |
| `OPERATIONS.md` | How the business is run: launch steps, numbers, stop rules |

```sh
npm install
npm test
npm run sample       # sample plans in out/
npm run build:demo   # one self-contained page, unlocked, in dist-demo/
npm run build        # production, needs the settings below
```

## Settings

| Name | Where | Secret |
| --- | --- | --- |
| `CHECKOUT_URL` | build | no. The Stripe payment link |
| `LICENCE_PUBLIC_KEY` | build | no. From `npm run keys` |
| `SELLER_NAME`, `SUPPORT_EMAIL`, `LEGAL_DATE` | build | no. Shown on the site |
| `LICENCE_PRIVATE_KEY` | server | **yes** |
| `STRIPE_SECRET_KEY` | server | **yes**. Use a restricted key that can only read Checkout Sessions, PaymentIntents and Charges |
| `STRIPE_PAYMENT_LINK_ID` | server | no. Starts with `plink_`. Stops purchases of other products from unlocking this one |

The folder name starts with an underscore so that GitHub Pages does not publish it with the rest of this repository. GitHub Pages and Vercel's Hobby plan don't allow commercial sites, so it needs Vercel Pro or another host that does.
