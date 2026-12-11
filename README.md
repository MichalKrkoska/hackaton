# StockGone · Hackathon build brief

**Pitch** — “This bag has been sitting for 160 days. Here’s the ad we’d run to sell it, and how much cash you could get back.”

We’re building for resellers with cash tied up in stock. They may happily sell a slow-moving item at cost to free up money for the next buy. When I Am is the potential pilot customer. The demo uses our Shopify copy of its luxury resale store. The product should work for other resellers too.

Implementation starts in [app/](app/). Use the [StockGone brand and interface guide](app/BRAND.md) for new screens.

## What we’re shipping

Build a **standalone desktop web app using the Base44 CLI**, backed by a **read-only custom Shopify app installed on the demo store** (`square-market-7uhwss2h`). Start with the oldest eligible in-stock product. Show the product, its age, one polished static Meta ad, and an editable proposed offer. **Skip** or **Approve creative** advances the queue. Approval saves the draft. Add swipe or arrow keys if the core flow is ready.

Use the exact listing photo. Crop or remove the background only if the item’s color, texture, and condition stay intact. Use real Meta ads as creative references and write original copy. Public library signals such as time live can inform the hook. Treat sales performance as a pilot question. Shopify price changes, Meta publishing, video, and Shopify Admin embedding are future work.

## Four workstreams

| Workstream | Deliverable | Done when |
| --- | --- | --- |
| **1. Shopify demo catalog** | Pick three convincing, in-stock items with original photos, prices, and stock. Choose a hero item and two follow-ups. Keep existing theme and listings where they already work. If the copy reset the dates, use clearly labeled demo inventory ages and costs. | The hero product shows a believable case for a markdown. |
| **2. Shopify connection** | Install a one-off custom app on the demo store. Keep credentials server-side in Base44. Pull product ID, title, original photo, price, currency, stock, and available dates. Use Shopify’s client credentials flow if the store and app are in the same Shopify organization. | Refreshing Base44 reflects a real change in the demo catalog. |
| **3. Base44 review and creative** | Build a single review screen and one excellent static layout. Apply the Oasis hook to the actual product photo. Let the merchant edit the offer, see the creative and cash estimate update, then approve or skip. | One product goes from Shopify to a saved, approved creative and the queue advances. |
| **4. Oasis research** | Start with a small set of real Meta Ad Library references. Have Oasis return a source link, a hook, and why it fits the selected item and offer. Feed that output into the ad. Verify one real run first. Add scheduled discovery if time and workspace access allow. | A completed Oasis run visibly changes the creative in Base44. |

Agree on one product record and one Oasis brief format first so the four workstreams can proceed in parallel. Keep the first pass to one currency.

## Cash and inventory rules

- **Estimated net cash back** = proposed sale price minus estimated fees, merchant-paid shipping, and ad spend, assuming the item sells. **Estimated profit** = net cash back minus item cost. For example, a $700 offer with $75 in estimated selling costs and $600 item cost shows **$625 cash back** and **$25 estimated profit**. Show break-even or a loss when the numbers say so. Leave profit blank when item cost is unknown.
- Sort oldest first. Call the creation-date proxy **catalog age**. Use **days in inventory** only when supported by inventory data or clearly labeled demo values. Refresh availability before generating or approving and skip sold-out items.

## Judging and submission

Enter **The Creative Department**. The rubric gives equal weight to design, uniqueness, technical execution, and business execution. Show the hero product, the Oasis brief feeding the finished ad, an offer edit, and approval. Keep a verified prior Oasis brief handy as a labeled fallback. Time the path to an approved creative and propose a paid ten-item pilot that measures days to sell and margin after ad spend. Describe When I Am as a potential pilot customer.

Assign one person to rehearse, record the working demo (Loom preferred), verify the published Base44 link, and submit by **4:00 p.m. ET on December 11, 2026**. The form asks for the project and team names, track, a 50–300 word description, demo video, a published Base44 link or public repo, and how Base44 and Oasis each do real work. [Official rules](https://localhost-nyc.com/hackathons/madison-avenue-the-media-and-advertising-hackathon-powered-b?tab=rules) · [Judging rubric](https://localhost-nyc.com/hackathons/madison-avenue-the-media-and-advertising-hackathon-powered-b?tab=judging) · [Submission requirements](https://localhost-nyc.com/hackathons/madison-avenue-the-media-and-advertising-hackathon-powered-b?tab=submission)

## Stockroom backend

The Base44 Shopify app and creative backend live under [app](app/README.md).
