import { secrets } from "base44:runtime";
import { createClientFromRequest } from "npm:@base44/sdk@0.8.65";
import { listShopifyCatalog, loadShopifyBrand } from "../shopify-catalog.ts";
import { oasisClient } from "./oasis.js";
import { createPreviewUrl } from "./preview.js";
import { ReviewError } from "./review.js";
import { loadTrendingTopics } from "./trending-topics.js";

export async function adminContext(request: Request) {
  const client = createClientFromRequest(request);
  const user = await client.auth.me().catch(() => null);
  if (!user) throw new ReviewError("Sign in to Stockroom.", 401);
  if (user.role !== "admin") throw new ReviewError("Stockroom admin access is required.", 403);

  function shopifyCredentials(): [string, string] {
    const clientId = secrets.get("SHOPIFY_CLIENT_ID");
    const clientSecret = secrets.get("SHOPIFY_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new ReviewError("The Shopify catalog is not configured.", 503);
    return [clientId, clientSecret];
  }

  return {
    entities: client.asServiceRole.entities,
    oasis: oasisClient((name: string) => secrets.get(name)),
    makeCreativePreview: (creative: Parameters<typeof createPreviewUrl>[0]) =>
      createPreviewUrl(creative, request.headers.get("Base44-App-Id"), secrets.get("OASIS_API_KEY")),
    async generateCreativeScene(description: string) {
      const { url } = await client.asServiceRole.integrations.Core.GenerateImage({
        prompt: `Create only scenery for a 9:16 luxury resale advertisement. The real listing photograph is added as a separate layer later. Leave space for it. No merchandise being advertised, lettering, branding, logos, rating stars, prices, or calls to action. Scene: ${description}`,
      });
      return url;
    },
    async makeProductCutout(imageUrl: string) {
      const { buildProductCutout } = await import("./product-cutout.ts");
      const file = await buildProductCutout(imageUrl);
      if (!file) return null;
      const { file_url } = await client.asServiceRole.integrations.Core.UploadFile({ file });
      return file_url;
    },
    fetchTrendingTopics: loadTrendingTopics,
    fetchCatalog: (includeCost = false) => listShopifyCatalog(...shopifyCredentials(), includeCost),
    adPlan: readAdPlan(secrets.get("STOCKGONE_AD_PLAN")),
    async fetchBrand() {
      const provided = secrets.get("STOCKROOM_BRAND_PROFILE");
      try {
        return await loadShopifyBrand(...shopifyCredentials());
      } catch (error) {
        console.error("Stockroom theme:", error instanceof Error ? error.message : "Unknown error");
      }
      if (provided) {
        const value = JSON.parse(provided);
        if (!value || Array.isArray(value) || typeof value !== "object") {
          throw new ReviewError("The brand profile must be a JSON object.", 503);
        }
        return value;
      }
      throw new ReviewError("The Shopify theme could not be read. Check read_themes or the brand profile.", 503);
    },
  };
}

function readAdPlan(raw: string | undefined) {
  if (!raw) return undefined;
  try {
    const { placements, budget } = JSON.parse(raw);
    if (Array.isArray(placements) && placements.length && placements.every((name) => typeof name === "string" && name.trim()) &&
        /^\d+(?:\.\d{1,2})?$/.test(budget?.amount ?? "") && Number(budget.amount) > 0 &&
        /^[A-Z]{3}$/.test(budget.currencyCode ?? "")) return { placements, budget };
  } catch {
    // A malformed optional plan should not block creative review.
  }
  return undefined;
}

export function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function failure(error: unknown) {
  if (error instanceof ReviewError) return reply({ error: error.message }, error.status);
  console.error("Stockroom backend:", error instanceof Error ? error.message : "Unknown error");
  return reply({ error: "Stockroom is temporarily unavailable." }, 502);
}
