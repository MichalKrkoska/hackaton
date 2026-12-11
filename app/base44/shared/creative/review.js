import { decide, latestVote } from "./plan.js";
import { eligible, recommendReview } from "./recommender.js";
import { listRows, productRow, saveReview } from "./store.js";
import { presentCreative, styleReviewDraft } from "./visual.js";

const actions = new Set(["approve", "reject_creative", "hide_product"]);

export class ReviewError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function preview(row, state, candidate, adPlan) {
  return {
    status: "ready", reviewId: state.plan.reviewId, product: row.product,
    creative: presentCreative(styleReviewDraft(candidate.creative, row.product, state)),
    activeCreative: state.approved ? presentCreative(state.approved) : null,
    ...(adPlan ? { adPlan } : {}),
  };
}

export async function nextReview(context, rowId) {
  const { CreativeProduct } = context.entities;
  for (let attempt = 0; attempt < 4; attempt++) {
    const recommendation = recommendReview((await listRows(CreativeProduct)).map(productRow), rowId);
    if (recommendation.status !== "ready") return recommendation;
    const { row, candidate } = recommendation;
    const { state } = row;
    const plan = state.plan;
    if (plan.currentId === candidate.id) return preview(row, state, candidate, context.adPlan);
    if (!plan.reviewId) {
      plan.reviewId = crypto.randomUUID();
      state.shown = (state.shown ?? 0) + 1;
    }
    plan.currentId = candidate.id;
    if (await saveReview(CreativeProduct, row, state)) return preview(row, state, candidate, context.adPlan);
  }
  return { status: "not_ready" };
}

export async function recordDecision(context, input) {
  const { reviewId, creativeId, action } = input ?? {};
  if (typeof reviewId !== "string" || typeof creativeId !== "string" || !actions.has(action)) {
    throw new ReviewError("Provide reviewId, creativeId and a supported action.", 400);
  }
  const { CreativeProduct } = context.entities;
  let verified = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    const rows = (await listRows(CreativeProduct)).map(productRow);
    const row = rows.find(({ state }) => state.plan?.reviewId === reviewId || latestVote(state, reviewId, creativeId));
    if (!row) throw new ReviewError("This review has expired.", 409);
    const { state } = row;
    const prior = latestVote(state, reviewId, creativeId);
    if (prior) {
      if (prior.action !== action) throw new ReviewError("A different decision was already saved.", 409);
      return { decision: action, ...await nextReview(context, action === "reject_creative" ? row.id : undefined) };
    }
    const candidate = state.plan?.candidates.find(({ id }) => id === creativeId);
    if (state.plan?.closed || state.plan?.currentId !== creativeId || candidate?.status !== "ready") {
      throw new ReviewError("This creative is no longer the current card.", 409);
    }
    if (action === "approve" && !verified) {
      const product = (await context.fetchCatalog()).find(({ id }) => id === row.shopify_id);
      if (!eligible(row) || !(product?.stock > 0)) {
        throw new ReviewError("This product is no longer in stock.", 409);
      }
      if (product.image?.url !== candidate.creative.imageUrl) {
        throw new ReviewError("The Shopify listing photo has changed. Refresh the catalog.", 409);
      }
      verified = true;
    }

    const next = decide(state, styleReviewDraft(candidate.creative, row.product, state), action, Date.now(), context.oasis.triageConfigured);
    if (!(await saveReview(CreativeProduct, row, next))) continue;
    return { decision: action, ...await nextReview(context, action === "reject_creative" ? row.id : undefined) };
  }
  throw new ReviewError("The review changed. Please retry.", 409);
}
