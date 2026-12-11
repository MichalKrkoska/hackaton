# Stockroom

A Base44 app that reads the When I Am demo catalog through the read-only **Stockroom Catalog** Shopify app. Open the [deployed deck](https://stockroom-90b2d99a.base44.app/) or the [Base44 dashboard](https://app.base44.com/apps/6b1c414cc56d64fa90b2d99a/editor/workspace/overview) with access to Michal’s Base44 workspace.

## Work from a checkout

Use Node 22. From this directory:

```sh
npm ci
npx base44 whoami
npx base44 link
npx base44 dev --remote
```

If the CLI needs a login, run `npx base44 login`. When linking, select the existing **Stockroom** app, ID `6b1c414cc56d64fa90b2d99a`. The remote dev command runs the local frontend against the linked app’s deployed backend. Deploy shared changes with `npx base44 deploy --build -y`.

## Oasis integration point

The browser calls `base44.functions.invoke('catalog', {})`. The function returns `{ products }`, sorted oldest first. Each product carries its Shopify GraphQL ID, title, creation date, positive stock count, listing URL, original image when present, and price with currency. Use the Shopify ID to match an Oasis brief to the selected product. The card component is in `src/ProductCard.jsx`.

For a second Base44 function that needs catalog data, reuse `listShopifyCatalog` from `base44/shared/shopify-catalog.ts` after checking access. The Shopify client ID and secret live in Base44 secrets. Keep Oasis credentials and any integration code that uses them server-side.
