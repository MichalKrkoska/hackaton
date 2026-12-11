import { readCreative, readMatches, readTemplates, readTriage, researchInput } from "./agents.js";
import { applyTriage, DESIGN_VERSION, fillCandidates, finishIfExhausted, preferenceSummary, rejectionCounts, usableCandidates } from "./plan.js";
import { eligible, rankProducts } from "./recommender.js";
import { compareAndSet, listRows, productRow, saveReview, weekRow } from "./store.js";
import { recentTrends, saveTrends } from "./trends.js";
import { saveTrendingTopics, storeResearchLeads } from "./trending-topics.js";
import { styleReviewDraft } from "./visual.js";
import { sceneUrl } from "./html-ad.js";

const JOB_TIMEOUT = 12 * 60_000;
const RESEARCH_TIMEOUT = 20 * 60_000;
const RESEARCH_INTERVAL = 60 * 60_000;
const RESEARCH_RETRY_DELAY = 10 * 60_000;
const SCENE_LEASE = 6 * 60_000;

function weekKey() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

function job(payload) {
  return { id: crypto.randomUUID(), payload, createdAt: Date.now() };
}

function hasRankedResearchRequest(week) {
  const payload = week?.request?.payload;
  return payload?.requireHookEvidence === true && payload.trendingTopicMarket === "US" && Array.isArray(payload.storeLeads);
}

async function runJobs(oasis, role, jobs, timeout = JOB_TIMEOUT) {
  const results = new Map();
  const expired = (item) => Date.now() - item.createdAt > timeout;
  const awaiting = jobs.filter((item) => item.submitted);
  if (awaiting.length) {
    const replies = await oasis.replies(role, new Set(awaiting.map((item) => item.id))).catch(() => new Map());
    for (const item of awaiting) {
      if (replies.has(item.id)) results.set(item.id, { done: true, value: replies.get(item.id) });
      else if (expired(item)) results.set(item.id, { done: true, value: null });
    }
  }
  await Promise.all(jobs.filter((item) => !item.submitted).map(async (item) => {
    if (expired(item)) {
      results.set(item.id, { done: true, value: null });
      return;
    }
    try {
      await oasis.start(role, item.id, item.payload);
      results.set(item.id, { ...item, submitted: true });
    } catch (error) {
      console.error(`Oasis ${role} submission failed:`, error instanceof Error ? error.message : "Unknown error");
      if (expired(item)) results.set(item.id, { done: true, value: null });
    }
  }));
  return results;
}

function excludedTemplates(state) {
  const rejected = [...rejectionCounts(state)].filter(([, count]) => count >= 2).map(([id]) => id);
  return [...new Set([...rejected, ...(state.plan?.retiredTemplates ?? [])])];
}

function workPending(state) {
  const plan = state.plan;
  return plan && !plan.closed && (plan.initialMatch || plan.designMatch || plan.rematch || plan.rematchNeeded || plan.triage ||
    usableCandidates(state).some(({ status }) => status === "queued" || status === "generating"));
}

function needsDesignRefresh(state) {
  const { plan } = state;
  return plan && !plan.closed && !plan.initialMatch && !plan.designMatch &&
    (!plan.refreshingDesigns || !workPending(state)) &&
    !plan.rematch && !plan.rematchNeeded &&
    !plan.researchGap && plan.designVersion !== DESIGN_VERSION &&
    usableCandidates(state).some(({ creative, status }) =>
      status === "ready" && !creative?.design?.html
    );
}

function canStartPlan(state, week, now) {
  const { plan } = state;
  return !plan || (plan.week !== week && (plan.closed || !plan.reviewId)) ||
    (plan.closed && !state.approved && state.cooldownUntil > 0 && state.cooldownUntil <= now);
}

export async function syncCatalog(context) {
  const { CreativeProduct } = context.entities;
  const [catalog, existing] = await Promise.all([context.fetchCatalog(true), listRows(CreativeProduct)]);
  const active = new Map(catalog.filter((product) => product.image?.url).map((product) => [product.id, product]));
  const newProducts = [];
  for (const record of existing) {
    const row = productRow(record);
    const product = active.get(row.shopify_id) ?? { ...row.product, stock: 0 };
    const snapshot = JSON.stringify(product);
    if (snapshot !== row.snapshot) {
      await refreshSnapshot(CreativeProduct, row, product, snapshot);
    }
    active.delete(row.shopify_id);
  }
  for (const product of active.values()) {
    newProducts.push({ shopify_id: product.id, snapshot: JSON.stringify(product) });
  }
  for (let i = 0; i < newProducts.length; i += 100) {
    await CreativeProduct.upsert(newProducts.slice(i, i + 100), { key: "shopify_id" });
  }
  return { synced: catalog.length };
}

async function refreshSnapshot(entity, firstRow, product, snapshot) {
  let row = firstRow;
  for (let attempt = 0; attempt < 4; attempt++) {
    const changes = { snapshot };
    if (row.state.plan && (product.image?.url !== row.product.image?.url ||
        JSON.stringify(product.price) !== JSON.stringify(row.product.price))) {
      changes.review = JSON.stringify({ ...row.state, plan: null });
    }
    if (await compareAndSet(entity, row, changes)) return;
    row = productRow(await entity.get(row.id));
  }
  throw new Error("The catalog changed during refresh. Retry the sync.");
}

export async function startWeek(context, rows) {
  const { CreativeWeek, CreativeProduct, CreativeTrend } = context.entities;
  const week = weekKey();
  const now = Date.now();
  const [saved] = await CreativeWeek.filter({ week }, "created_date", 1);
  const existing = saved ? weekRow(saved) : null;
  if (hasRankedResearchRequest(existing)) return { status: "pending", week };
  const products = rows ?? (await listRows(CreativeProduct)).map(productRow);
  const inStock = products.filter(({ product, state }) => product.stock > 0 && !state.hidden);
  const gaps = inStock.flatMap(({ id, product, state }) => state.plan?.researchGap
    ? [{
      productId: id, productTitle: product.title, id: state.plan.researchGap.id,
      reason: state.plan.researchGap.reason,
    }] : []).slice(0, 4);
  if (!gaps.length && !existing?.request && existing?.nextProbeAt > now) return { status: existing.status, week };

  const [templates, brand, trendingTopics] = await Promise.all([
    recentTrends(CreativeTrend),
    context.fetchBrand(),
    context.fetchTrendingTopics?.() ?? [],
  ]);
  if (context.entities.CreativeResearchLead && trendingTopics.length) {
    await saveTrendingTopics(context.entities.CreativeResearchLead, trendingTopics).catch((error) => {
      console.error("Could not save Google Trends leads:", error);
    });
  }
  const storedLeads = context.entities.CreativeResearchLead;
  const cutoff = (days) => new Date(now - days * 86_400_000).toISOString();
  const [liveTopics, storeLeads] = storedLeads ? await Promise.all([
    storedLeads.filter({ kind: "search", last_seen: { $gte: cutoff(1) } }, "-signal_value", 15).catch(() => []),
    storeResearchLeads(storedLeads).catch(() => []),
  ]) : [[], []];
  const preferences = preferenceSummary(products);
  const inventory = {
    inStockCount: inStock.length,
    exampleTitles: rankProducts(inStock).slice(0, 20).map(({ product }) => product.title),
  };
  const request = job(researchInput(brand, preferences, inventory, templates, gaps, {
    trendingTopics: liveTopics.length ? liveTopics.map((lead) => ({
      topic: lead.topic, startedAt: lead.started_at, searchVolume: lead.signal_value,
    })) : trendingTopics,
    storeLeads: storeLeads.map((lead) =>
      ({ topic: lead.topic, evidence: lead.signal, source: lead.source_url, storeFit: lead.store_fit })
    ),
  }));
  const research = JSON.stringify({
    brand, preferences, request, nextProbeAt: now + RESEARCH_INTERVAL,
    templates: existing?.templates,
  });
  const status = templates.length ? "ready" : "pending";
  let record;
  if (existing) {
    if (!(await compareAndSet(CreativeWeek, existing, { status, research }))) {
      return { status: "pending", week };
    }
    record = weekRow({ ...existing, revision: existing.revision + 1, status, research });
  } else {
    record = weekRow(await CreativeWeek.create({ week, status, research }));
  }
  await advanceResearch(context, record);
  return { status: "pending", week };
}

async function advanceResearch(context, week) {
  const [update] = (await runJobs(context.oasis, "researcher", [week.request], RESEARCH_TIMEOUT)).values();
  if (!update) return;
  const research = {
    brand: week.brand, preferences: week.preferences,
    nextProbeAt: week.nextProbeAt,
  };
  let status = week.status;
  if (update.done) {
    const templates = readTemplates(update.value, { requireRanked: true, requireHook: true });
    const searched = Boolean(templates) ||
      (Array.isArray(update.value?.templates) && update.value.templates.length === 0);
    research.lastSearchAt = new Date().toISOString();
    research.lastSearchStatus = searched ? "completed" : "failed";
    if (templates) {
      await saveTrends(context.entities.CreativeTrend, templates, research.lastSearchAt);
      status = "ready";
    } else if (!searched && week.status !== "ready") {
      status = "failed";
    }
    await settleResearchGaps(context.entities.CreativeProduct,
      week.request.payload.matchmakerRequests ?? [], Boolean(templates));
    if (!searched) research.nextProbeAt = Date.now() + RESEARCH_RETRY_DELAY;
  } else research.request = update;
  if (week.templates?.length) research.templates = week.templates;
  await compareAndSet(context.entities.CreativeWeek, week, { status, research: JSON.stringify(research) });
}

async function settleResearchGaps(entity, gaps, foundTrends) {
  for (const gap of gaps) {
    const saved = await entity.get(gap.productId);
    if (!saved) continue;
    const row = productRow(saved);
    const { plan } = row.state;
    if (plan?.researchGap?.id !== gap.id) continue;
    delete plan.researchGap;
    if (foundTrends) {
      plan.researchHandoff = { requestId: gap.id, reason: gap.reason };
      plan.rematchNeeded = true;
    }
    finishIfExhausted(row.state, Date.now());
    // Keep the request retryable until every affected product was updated.
    if (!(await saveReview(entity, row, row.state))) throw new Error("Product changed during research handoff");
  }
}

function productForCreative({ unitCost, ...product }) {
  return product;
}

function matchInput(row, week, excluded) {
  const { state, product } = row;
  return {
    product: productForCreative(product), brand: week.brand, preferences: week.preferences,
    templates: week.templates.filter(({ id }) => !excluded.includes(id)).map(({ referenceAd, ...template }) =>
      ({ ...template, ...(referenceAd ? {
        popularity: referenceAd.popularity,
        referenceVisual: referenceAd.visualUrl,
      } : {}) })
    ),
    approved: state.approved ? {
      templateId: state.approved.templateId, template: state.approved.template,
      design: state.approved.design,
    } : null,
    feedback: (state.votes ?? []).slice(-12),
    creatorFeedback: (state.plan?.creatorFeedback ?? []).slice(-4),
    researcherHandoff: state.plan?.researchHandoff ?? null,
  };
}

function initialPlan(row, week) {
  return {
    week: week.week,
    designVersion: DESIGN_VERSION,
    matches: [],
    candidates: [],
    templates: week.templates,
    initialMatch: job(matchInput(row, week, [])),
  };
}

function creatorJob(row, week, candidate, candidates) {
  const template = (row.state.plan.templates ?? week.templates ?? []).find(({ id }) => id === candidate.templateId);
  const other = candidates.filter(({ id }) => id !== candidate.id).slice(-12);
  return {
    id: candidate.id, createdAt: Date.now(),
    payload: {
      product: productForCreative(row.product), brand: week.brand, preferences: week.preferences, template,
      variant: candidate.variant,
      matchReason: candidate.reason,
      conceptBrief: candidate.conceptBrief,
      visualDirection: candidate.direction ?? (candidate.variant === 0
        ? "Use the most suitable presentation for the template."
        : "Change the photo position, color and opening hook to support the new concept."),
      designRefresh: Boolean(row.state.plan.refreshingDesigns),
      earlierVisuals: other.flatMap(({ id, templateId, creative }) =>
        creative?.design ? [{ id, templateId, design: creative.design }] : []
      ),
      feedback: (row.state.votes ?? []).slice(-12),
      approved: row.state.approved?.design ?? null,
    },
  };
}

async function previewJob(context, state, candidate, creative, revision) {
  const preview = async (draft) => context.makeCreativePreview(styleReviewDraft(draft, draftProduct, state))
    .catch(() => null);
  const draftProduct = { title: creative.productTitle };
  const draft = styleReviewDraft(creative, draftProduct, state);
  const earlier = state.plan.candidates.filter(({ id }) => id !== candidate.id)
    .flatMap((item) => item.previewDraft || item.creative ? [item.previewDraft ?? item.creative] : []).slice(-2);
  const [url, ...previousPreviews] = await Promise.all([preview(draft), ...earlier.map(preview)]);
  if (!url) return false;
  const { previewReview: _previous, ...payload } = candidate.request.payload;
  candidate.previewDraft = draft;
  candidate.previewRevision = revision;
  candidate.request = job({
    ...payload,
    previewReview: { url, previousPreviews: previousPreviews.filter(Boolean), design: draft.design,
      previousDesigns: earlier.map(({ design }) => design), canRevise: revision === 0 },
  });
  return true;
}

function completeCreative(candidate, creative, previewStatus) {
  candidate.status = creative ? "ready" : "failed";
  if (creative) candidate.creative = { ...creative, ...(previewStatus ? { previewStatus } : {}) };
  delete candidate.request;
  delete candidate.previewDraft;
  delete candidate.previewRevision;
  delete candidate.sceneDraft;
  delete candidate.sceneStartedAt;
}

function designClash(design, candidates, id) {
  const previousDesigns = candidates.filter((item) => item.id !== id)
    .map((item) => item.previewDraft?.design ?? item.sceneDraft?.design ?? item.creative?.design);
  if (design.html) {
    return previousDesigns.find((other) => other?.html && other.html === design.html);
  }
  const signature = ({ artboard, background }) => {
    const photo = artboard.find(({ kind }) => kind === "photo");
    const { font } = artboard.find(({ kind }) => kind === "headline");
    return { photo, font, background };
  };
  const next = signature(design);
  return previousDesigns.filter((other) => other?.artboard)
    .find((other) => {
      const previous = signature(other);
      const samePosition = Math.abs(previous.photo.x - next.photo.x) < 100 &&
        Math.abs(previous.photo.y - next.photo.y) < 180 &&
        Math.abs(previous.photo.width - next.photo.width) < 140 &&
        Math.abs(previous.photo.rotation - next.photo.rotation) < 7;
      const colors = [1, 3, 5].map((start) =>
        parseInt(previous.background.slice(start, start + 2), 16) - parseInt(next.background.slice(start, start + 2), 16)
      );
      const sameColor = Math.hypot(...colors) < 85;
      return Number(samePosition) + Number(sameColor) + Number(previous.font === next.font) >= 2;
    });
}

async function finishDraft(context, state, candidate, draft) {
  if (context.makeCreativePreview && await previewJob(context, state, candidate, draft, 0)) return;
  completeCreative(candidate, draft, context.makeCreativePreview ? "unavailable" : undefined);
}

async function prepareDraftMedia(context, firstRow) {
  const entity = context.entities.CreativeProduct;
  const candidate = usableCandidates(firstRow.state).find(item => item.sceneDraft &&
    (!item.sceneStartedAt || Date.now() - item.sceneStartedAt >= SCENE_LEASE));
  if (!candidate) return false;
  const startedAt = Date.now();
  const previousStart = candidate.sceneStartedAt;
  candidate.sceneStartedAt = startedAt;
  if (!(await saveReview(entity, firstRow, firstRow.state))) return true;
  // An interrupted generation falls back to the HTML palette rather than spending credits twice.
  const { design, imageUrl } = candidate.sceneDraft;
  const [image, cutout] = await Promise.all([
    !previousStart && design.scenePrompt && context.generateCreativeScene
      ? context.generateCreativeScene(design.scenePrompt).then(sceneUrl).catch(() => null) : null,
    !previousStart && design.productTreatment === "cutout" && context.makeProductCutout
      ? context.makeProductCutout(imageUrl).then(sceneUrl).catch(() => null) : null,
  ]);
  for (let attempt = 0; attempt < 4; attempt++) {
    const saved = await entity.get(firstRow.id);
    if (!saved) return true;
    const row = productRow(saved);
    const pending = usableCandidates(row.state).find(({ id, sceneStartedAt }) =>
      id === candidate.id && sceneStartedAt === startedAt);
    if (!pending?.sceneDraft) return true;
    const draft = { ...pending.sceneDraft, ...(image ? { sceneImageUrl: image.href } : {}),
      ...(cutout ? { productCutoutUrl: cutout.href } : {}) };
    delete pending.sceneDraft;
    delete pending.sceneStartedAt;
    await finishDraft(context, row.state, pending, draft);
    if (await saveReview(entity, row, row.state)) return true;
  }
  return true;
}

export async function advanceProduct(context, productId, knownWeeks) {
  const { CreativeProduct, CreativeWeek } = context.entities;
  const [record, weekRecords] = await Promise.all([
    CreativeProduct.get(productId),
    knownWeeks ?? CreativeWeek.filter({ status: "ready" }, "-week", 100),
  ]);
  if (!record) return;
  const weeks = weekRecords.map(weekRow);
  const row = productRow(record);
  if (!eligible(row) || !weeks.length) return;
  const state = row.state;
  const newest = weeks[0];
  let plan = state.plan;
  if (canStartPlan(state, newest.week, Date.now())) {
    const templates = await recentTrends(context.entities.CreativeTrend);
    if (!templates.length) return;
    plan = initialPlan(row, { ...newest, templates });
    state.plan = plan;
    delete state.cooldownUntil;
    if (!(await saveReview(CreativeProduct, row, state))) return true;
    row.revision++;
  }
  if (plan.closed) return;
  if (await prepareDraftMedia(context, row)) return true;
  const week = weeks.find((item) => item.week === plan.week);
  if (!week) return;

  const before = JSON.stringify(state);
  if (needsDesignRefresh(state)) {
    const excluded = excludedTemplates(state);
    const templates = await recentTrends(context.entities.CreativeTrend);
    if (templates.some(({ id }) => !excluded.includes(id))) {
      plan.designVersion = DESIGN_VERSION;
      plan.templates = [...new Map([...(plan.templates ?? []), ...templates].map(template => [template.id, template])).values()];
      plan.designMatch = job(matchInput(row, { ...week, templates }, excluded));
    }
  }
  if (plan.rematchNeeded && !plan.rematch) {
    const templates = await recentTrends(context.entities.CreativeTrend);
    plan.templates = [...new Map([...(plan.templates ?? []), ...templates].map((template) => [template.id, template])).values()];
    plan.rematch = job(matchInput(row, { ...week, templates }, excludedTemplates(state)));
    plan.rematchNeeded = false;
    plan.rematchUsed = true;
  }
  // Persist newly chosen request IDs and payloads before sending any requests.
  for (const candidate of usableCandidates(state)) {
    if (candidate.status === "queued") {
      if (plan.nextDirection && !candidate.direction) {
        candidate.direction = plan.nextDirection;
        delete plan.nextDirection;
      }
      candidate.request = creatorJob(row, week, candidate, plan.candidates);
      candidate.status = "generating";
    }
  }
  if (JSON.stringify(state) !== before) {
    if (!(await saveReview(CreativeProduct, row, state))) return true;
    row.revision++;
  }

  const matchKey = plan.initialMatch ? "initialMatch" : plan.designMatch ? "designMatch" : "rematch";
  const match = plan[matchKey];
  const triage = plan.triage;
  const candidates = usableCandidates(state).filter((candidate) => candidate.status === "generating" && !candidate.sceneDraft);
  const [matched, rendered, triaged] = await Promise.all([
    match ? runJobs(context.oasis, "matchmaker", [match]) : new Map(),
    candidates.length ? runJobs(context.oasis, "creator", candidates.map(({ request }) => request)) : new Map(),
    triage && context.oasis.triageConfigured ? runJobs(context.oasis, "triage", [triage], 15_000) : new Map(),
  ]);
  if (!matched.size && !rendered.size && !triaged.size) return Boolean(workPending(state));

  const matchResult = match && matched.get(match.id);
  if (matchResult) {
    if (matchResult.done) {
      const matches = readMatches(matchResult.value, match.payload.templates, excludedTemplates(state));
      if (matchKey === "designMatch") {
        const concepts = matches?.filter(({ concept }) => concept);
        const priorMatches = plan.matches.filter(({ templateId }) =>
          plan.templates.some(({ id }) => id === templateId) && !excludedTemplates(state).includes(templateId)
        );
        const briefs = concepts?.length ? concepts : matches?.length ? matches : priorMatches;
        if (briefs.length) {
          plan.matches = briefs;
          plan.designVersion = DESIGN_VERSION;
          plan.refreshingDesigns = true;
        }
      } else if (matches) plan.matches = matches;
      delete plan[matchKey];
      if (matchKey === "initialMatch" && !matches) plan.failed = true;
      if (matchKey !== "designMatch" && matches?.length === 0 && !state.approved && !plan.researchAsked) {
        const reason = typeof matchResult.value.gap === "string" ? matchResult.value.gap.trim().slice(0, 500) : "";
        plan.researchGap = { id: match.id, reason: reason || "No existing template fits this item." };
        plan.researchAsked = true;
      }
    } else plan[matchKey] = matchResult;
  }

  for (const candidate of candidates) {
    const result = rendered.get(candidate.request.id);
    if (!result) continue;
    if (!result.done) {
      candidate.request = result;
      continue;
    }
    const design = readCreative(result.value);
    const template = candidate.request.payload.template;
    if (candidate.previewDraft) {
      const draft = candidate.previewDraft;
      const decision = result.value?.previewDecision;
      if (decision === "accept") {
        completeCreative(candidate, draft, "accepted");
      } else if (decision === "revise" && design && candidate.previewRevision === 0 &&
          (!candidate.request.payload.designRefresh ||
            ((design.artboard || design.html) && !designClash(design, plan.candidates, candidate.id)))) {
        design.composition ??= draft.design.composition;
        const { reviewStory: _reviewStory, ...base } = draft;
        const revised = { ...base, design };
        if (!(await previewJob(context, state, candidate, revised, 1))) {
          completeCreative(candidate, styleReviewDraft(revised, row.product, state), "unavailable");
        }
      } else {
        completeCreative(candidate, ["revise", "reject"].includes(decision) ? null : draft, "unavailable");
      }
      continue;
    }
    if (typeof result.value?.html === "string" && !design?.html && !candidate.request.payload.htmlRetry) {
      candidate.request = job({ ...candidate.request.payload, htmlRetry: true,
        visualDirection: "Your HTML was rejected. Use only the listed tags, double-quoted inline styles, and one copy token per text node. On product-photo use layout, transforms or box-shadow. Include headline, valueProp and cta, and exactly one product-photo." });
      continue;
    }
    if (candidate.request.payload.designRefresh && result.value?.status !== "no_fit") {
      const custom = design?.html || design?.artboard;
      const resembling = custom ? designClash(design, plan.candidates, candidate.id) : null;
      if (!custom || resembling) {
        if (!candidate.request.payload.diversityRetry) {
          candidate.request = job({ ...candidate.request.payload, diversityRetry: true, resembling,
            visualDirection: "Submit a complete HTML design with a different dominant color, headline font, and photo placement or rotation." });
        } else completeCreative(candidate, null);
        continue;
      }
    }
    if (result.value?.status === "no_fit" && typeof result.value.reason === "string" && result.value.reason.trim()) {
      const feedback = plan.creatorFeedback ?? [];
      if (!feedback.some(({ templateId }) => templateId === candidate.templateId)) {
        plan.creatorFeedback = [...feedback, {
          templateId: candidate.templateId, reason: result.value.reason.trim().slice(0, 500), requestId: candidate.id,
        }];
        plan.retiredTemplates = [...new Set([...(plan.retiredTemplates ?? []), candidate.templateId])];
        if (feedback.length < 2) plan.rematchNeeded = true;
      }
    }
    const sibling = plan.candidates.find((item) =>
      item.id !== candidate.id && item.templateId === candidate.templateId && item.creative
    );
    if (design && !design.composition && !design.artboard && !design.html && template.visualLayout) {
      design.layout = template.visualLayout;
    } else if (design && !design.composition && !design.artboard && !design.html && sibling?.creative.design.layout === design.layout) {
      design.layout = design.layout === "split" ? "editorial" : "split";
    }
    const creative = design && {
      id: candidate.id, week: week.week, templateId: candidate.templateId, template: template.name,
      productTitle: candidate.request.payload.product.title,
      imageUrl: candidate.request.payload.product.image.url, design, sourceUrls: template.sources,
      offer: candidate.request.payload.product.price,
    };
    if (creative && ((design.scenePrompt && context.generateCreativeScene) ||
        (design.productTreatment === "cutout" && context.makeProductCutout))) {
      candidate.sceneDraft = creative;
    } else if (creative) await finishDraft(context, state, candidate, creative);
    else completeCreative(candidate, null);
  }

  const triageResult = triage && triaged.get(triage.id);
  if (triageResult?.done) {
    delete plan.triage;
    applyTriage(state, triage, readTriage(triageResult.value));
  } else if (triageResult) plan.triage = triageResult;

  if (!plan.initialMatch) {
    if (plan.refreshingDesigns && plan.candidates.some(({ status, creative, designVersion }) =>
      status === "ready" && designVersion === plan.designVersion && (creative?.design?.html || creative?.design?.artboard))) {
      plan.candidates = plan.candidates.map(candidate =>
        candidate.id !== plan.currentId && candidate.status === "ready" && candidate.designVersion !== plan.designVersion
          ? { ...candidate, status: "retired" } : candidate
      );
    }
    plan.candidates = fillCandidates(state, plan.matches);
    if (state.approved && !plan.matches.length && !plan.rematch) plan.closed = true;
    else finishIfExhausted(state, Date.now());
  }
  plan.workedAt = Date.now();
  if (!(await saveReview(CreativeProduct, row, state))) return true;
  return Boolean(workPending(state));
}

export async function drainJobs(context, { continuous = false } = {}) {
  const { CreativeWeek, CreativeProduct } = context.entities;
  const [pending, ready, records] = await Promise.all([
    CreativeWeek.filter({}, "-week", 1),
    CreativeWeek.filter({ status: "ready" }, "-week", 100),
    listRows(CreativeProduct),
  ]);
  const latest = pending[0] ? weekRow(pending[0]) : null;
  const research = (hasRankedResearchRequest(latest)
    ? advanceResearch(context, latest)
    : continuous ? startWeek(context, records.map(productRow)) : Promise.resolve()).catch((error) => {
    console.error("StockGone research cycle:", error instanceof Error ? error.message : "Unknown error");
  });
  if (!ready[0]) {
    await research;
    return { status: "awaiting_research" };
  }
  const now = Date.now();
  const products = rankProducts(records.map(productRow), now).filter(({ state }) =>
    canStartPlan(state, ready[0].week, now) || needsDesignRefresh(state) || workPending(state)
  );
  products.sort((first, second) =>
    Number(!first.state.plan?.reviewId) - Number(!second.state.plan?.reviewId) ||
    (first.state.plan?.workedAt ?? 0) - (second.state.plan?.workedAt ?? 0)
  );
  const [results] = await Promise.all([
    Promise.allSettled(products.slice(0, 8).map(({ id }) => advanceProduct(context, id, ready))),
    research,
  ]);
  const failed = results.filter(({ status }) => status === "rejected");
  for (const { reason } of failed) {
    console.error("Stockroom product job:", reason instanceof Error ? reason.message : "Unknown error");
  }
  return { status: "processed", worked: results.length, failed: failed.length };
}
