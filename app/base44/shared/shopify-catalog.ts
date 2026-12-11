const shop = 'square-market-7uhwss2h.myshopify.com';
const adminApiVersion = '2026-10';

const query = `query Catalog($after: String) {
  products(first: 100, after: $after, sortKey: CREATED_AT, query: "status:active AND published_status:published AND inventory_total:>0") {
    nodes {
      id
      title
      handle
      createdAt
      totalInventory
      onlineStoreUrl
      featuredMedia { preview { image { url altText } } }
      priceRangeV2 { minVariantPrice { amount currencyCode } maxVariantPrice { amount } }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

type ProductImage = { url: string; altText: string | null };
type Money = { amount: string; currencyCode: string };
type ShopifyProduct = {
  id: string;
  title: string;
  handle: string;
  createdAt: string;
  totalInventory: number;
  onlineStoreUrl: string | null;
  featuredMedia: { preview: { image: ProductImage | null } | null } | null;
  priceRangeV2: { minVariantPrice: Money; maxVariantPrice: { amount: string } };
};

type ProductPage = {
  nodes: ShopifyProduct[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

export type CatalogProduct = {
  id: string;
  title: string;
  createdAt: string;
  stock: number;
  url: string;
  image: ProductImage | null;
  price: Money;
  hasPriceRange: boolean;
};

export async function listShopifyCatalog(clientId: string, clientSecret: string): Promise<CatalogProduct[]> {
  const signal = AbortSignal.timeout(20000);
  const tokenResponse = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal,
  });
  const token = await tokenResponse.json();
  if (!tokenResponse.ok || typeof token.access_token !== 'string' || !token.access_token) {
    throw new Error(`Shopify token exchange failed (${tokenResponse.status})`);
  }

  const products = new Map<string, ShopifyProduct>();
  const seenCursors = new Set<string>();
  let after: string | null = null;
  do {
    const response = await fetch(`https://${shop}/admin/api/${adminApiVersion}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token.access_token },
      body: JSON.stringify({ query, variables: { after } }),
      signal,
    });
    const { data, errors } = await response.json();
    const page: ProductPage | undefined = data?.products;
    if (!response.ok || errors?.length || !page) {
      throw new Error(`Shopify catalog query failed (${response.status}): ${errors?.[0]?.message ?? 'No product page'}`);
    }

    for (const product of page.nodes) products.set(product.id, product);

    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    if (page.pageInfo.hasNextPage && (!after || seenCursors.has(after))) {
      throw new Error('Invalid Shopify catalog cursor');
    }
    if (after) seenCursors.add(after);
  } while (after);

  return [...products.values()]
    .filter(product => product.totalInventory > 0)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id))
    .map(product => ({
      id: product.id,
      title: product.title,
      createdAt: product.createdAt,
      stock: product.totalInventory,
      // Shopify omits onlineStoreUrl when the demo storefront is password-protected.
      url: product.onlineStoreUrl ?? `https://${shop}/products/${encodeURIComponent(product.handle)}`,
      image: product.featuredMedia?.preview?.image ?? null,
      price: product.priceRangeV2.minVariantPrice,
      hasPriceRange: product.priceRangeV2.minVariantPrice.amount !== product.priceRangeV2.maxVariantPrice.amount,
    }));
}
