import { secrets } from 'base44:runtime';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { listShopifyCatalog } from '../../shared/shopify-catalog.ts';

export default async function catalog(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Use POST to load the catalog.' }, { status: 405, headers: { Allow: 'POST' } });
  }

  const user = await createClientFromRequest(request).auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Sign in to open the stockroom.' }, { status: 401 });

  const clientId = secrets.get('SHOPIFY_CLIENT_ID');
  const clientSecret = secrets.get('SHOPIFY_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    return Response.json({ error: 'The Shopify catalog has not been connected yet.' }, { status: 503 });
  }

  try {
    const products = await listShopifyCatalog(clientId, clientSecret);
    return Response.json({ products }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Shopify catalog error');
    return Response.json({ error: 'Shopify is temporarily unavailable. Please retry.' }, { status: 502 });
  }
}
