# StockGone

A Base44 app for reviewing slow-moving inventory. The existing read-only Shopify catalog connection supplies the products. Open the [deployed deck](https://stockroom-90b2d99a.base44.app/) or the [Base44 dashboard](https://app.base44.com/apps/6b1c414cc56d64fa90b2d99a/editor/workspace/overview) with access to Michal’s Base44 workspace.

## Work from a checkout

Use Node 22. From this directory:

```sh
npm ci
npx base44 whoami
npx base44 link
npx base44 dev --remote
```

If the CLI needs a login, run `npx base44 login`. When linking, select the existing **StockGone** app, ID `6b1c414cc56d64fa90b2d99a`. The remote dev command runs the local frontend against the linked app’s deployed backend. For site-only changes, use `base44 build` followed by `base44 site deploy`.

## Design

Read the [StockGone brand and interface guide](BRAND.md) before adding or changing screens.

## Review API

Both functions require a signed-in StockGone admin. Use the existing Base44 client.

| Function | Payload | Result |
|---|---|---|
| `review-next` | `{}` | `ready` with the product, review ID and creative, `not_ready` while work is pending, or `empty` |
| `review-decision` | `{ reviewId, creativeId, action }` | The same response plus the saved decision. Actions are `approve`, `reject_creative`, and `hide_product`. |

An approval makes the exact asset and copy active inside Base44. The response includes the creator's rendered SVG for inline mounting, its original Shopify photo URL, and the ad copy. Keep SVG inline so the browser can load the product photo. Rejected creatives are excluded from the current review. Exhausted reviews cool down for 72 hours. A product opt-out excludes the product from the deck. A weekly replacement keeps the prior approval active until a replacement is approved.

## Oasis configuration

Create an Oasis workspace API key under [Developer keys](https://joinoasis.com/settings/api) and add `OASIS_API_KEY` to the Git-ignored `.env.local` at the repository root. From the root, run:

```sh
node --env-file=.env.local scripts/setup-oasis.mjs
```

The script writes a Git-ignored `.env.oasis` with the key and separate agent and room IDs for the researcher, matchmaker, creator, and rejection triage agent. Ensure the researcher can browse the authorized public sources in Oasis. Upload those settings to the linked StockGone app from `app/` with `base44 secrets set --env-file ../.env.oasis`.

The Shopify app needs `read_themes` to derive the brand profile from the published theme. If theme access is pending, the backend can use the JSON brand profile in the Base44 secret `STOCKROOM_BRAND_PROFILE`. StockGone’s fallback describes the public When I Am storefront.

Create or update each named entity through the Base44 entity-schema API. A full entity push replaces the remote schema set, including any app-specific User fields. Deploy the three named functions from `app/`:

```sh
base44 functions deploy review-next review-decision creative-jobs
```

The files in `base44/workflows/` define hourly catalog sync and a continuous worker built from overlapping scheduled runs. Each run processes work about every 12 seconds, and a database lease keeps overlapping runs from dispatching the same work. After setup, invoke `creative-jobs` as an app admin with `{ "mode": "sync" }` and `{ "mode": "continuous" }` to process a cycle immediately. Use `{ "mode": "tick" }` to inspect one processing pass. A rejection returns a ready alternative immediately when available. In the background, the triage agent chooses whether to revise the visual or retire its template and passes a short direction to the next creative. The local review rules continue if the triage reply is late.

The worker asks the Oasis researcher to browse current ad sources every hour. It stores each pattern with the original ad caption, advertiser, listing link, direct source image URL, and reported popularity metric in the private Base44 trend library. Images remain hosted by the source. Matching and generation run in the background even when the review deck is closed. The worker prepares up to three candidates for eligible products, favoring older inventory with fewer previous appearances when picking up new work. An exhausted product without an active approval can get another batch after its three-day cooldown. The review endpoints only select ready creatives and record decisions. New matches and rematches use patterns with evidence collected in the last 14 days. Existing review plans retain their selected template details. If the matchmaker finds no suitable pattern, it queues the product’s gap for the background researcher and then re-matches against the resulting library. If the creator rules out a template, its reason goes back to the matchmaker and that template is excluded from the retry.

## Merchant screens

**Review** displays the exact rendered creative from the review response. Mouse and touch swipes use the same decision endpoint as the buttons. The backend rechecks availability on approval and saves the creative in StockGone.

Review uses the current selling price for cash freed up and displays approximate gross profit when an unambiguous single-variant Shopify unit cost is available in the synced catalog. Review can display a merchant-configured proposed plan from the Base44 secret `STOCKGONE_AD_PLAN`, such as `{"placements":["Instagram","Facebook"],"budget":{"amount":"40","currencyCode":"USD"}}`.

**Research** uses the admin-only `research-status` function to read live Oasis run progress and sourced patterns from the trend library. Deploy this separate read endpoint with `npx base44 functions deploy research-status`.
