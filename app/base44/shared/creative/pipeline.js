import { readCreative, readMatches, readTemplates, readTriage, researchInput } from "./agents.js";
import { applyTriage, fillCandidates, finishIfExhausted, preferenceSummary, rejectionCounts, usableCandidates } from "./plan.js";
import { eligible, rankProducts } from "./recommender.js";
import { compareAndSet, listRows, productRow, saveReview, weekRow } from "./store.js";

const JOB_TIMEOUT = 12 * 60_000;

function weekKey() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

function job(payload) {
  return { id: crypto.randomUUID(), payload, createdAt: Date.now() };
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
  return plan && !plan.closed && (plan.initialMatch || plan.rematch || plan.rematchNeeded || plan.triage ||
    usableCandidates(state).some(({ status }) => status === "queued" || status === "generating"));
}

export async function syncCatalog(context) {
  const { CreativeProduct } = context.entities;
  const [catalog, existing] = await Promise.all([context.fetchCatalog(), listRows(CreativeProduct)]);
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

export async function startWeek(context) {
  const { CreativeWeek, CreativeProduct } = context.entities;
  const week = weekKey();
  const [existing] = await CreativeWeek.filter({ week }, "created_date", 1);
  if (existing) return { status: existing.status, week };
  const [brand, products] = await Promise.all([context.fetchBrand(), listRows(CreativeProduct)]);
  const preferences = preferenceSummary(products.map(productRow));
  const request = job(researchInput(brand, preferences));
  const row = await CreativeWeek.create({
    week, status: "pending", research: JSON.stringify({ request, brand, preferences }),
  });
  await advanceResearch(context, weekRow(row));
  return { status: "pending", week };
}

async function advanceResearch(context, week) {
  const [update] = (await runJobs(context.oasis, "researcher", [week.request])).values();
  if (!update) return;
  const templates = update.done ? readTemplates(update.value) : null;
  const research = { brand: week.brand, preferences: week.preferences, request: week.request };
  if (templates) research.templates = templates;
  if (!update.done) research.request = update;
  await compareAndSet(context.entities.CreativeWeek, week, {
    status: update.done ? (templates ? "ready" : "failed") : "pending",
    research: JSON.stringify(research),
  });
}

function matchInput(row, week, excluded) {
  const { state, product } = row;
  return {
    product, brand: week.brand, preferences: week.preferences,
    templates: week.templates.filter(({ id }) => !excluded.includes(id)),
    approved: state.approved ? {
      templateId: state.approved.templateId, template: state.approved.template,
      design: state.approved.design,
    } : null,
    feedback: (state.votes ?? []).slice(-12),
  };
}

function initialPlan(row, week) {
  return {
    week: week.week,
    matches: [],
    candidates: [],
    initialMatch: job(matchInput(row, week, [])),
  };
}

function creatorJob(row, week, candidate, candidates) {
  const template = week.templates.find(({ id }) => id === candidate.templateId);
  const other = candidates.filter(({ id }) => id !== candidate.id).slice(-12);
  return {
    id: candidate.id, createdAt: Date.now(),
    payload: {
      product: row.product, brand: week.brand, preferences: week.preferences, template,
      variant: candidate.variant,
      visualDirection: candidate.direction ?? (candidate.variant === 0
        ? "Use the most suitable presentation for the template."
        : "Make this materially different. Change the photo placement, hierarchy and copy angle."),
      earlierVisuals: other.flatMap(({ id, templateId, design }) => design ? [{ id, templateId, design }] : []),
      feedback: (row.state.votes ?? []).slice(-12),
      approved: row.state.approved?.design ?? null,
    },
  };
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
  if (!plan || (plan.week !== newest.week && (plan.closed || !plan.reviewId))) {
    plan = initialPlan(row, newest);
    state.plan = plan;
    if (!(await saveReview(CreativeProduct, row, state))) return;
    row.revision++;
  }
  if (plan.closed) return;
  const week = weeks.find((item) => item.week === plan.week);
  if (!week) return;

  const before = JSON.stringify(state);
  if (plan.rematchNeeded && !plan.rematch) {
    plan.rematch = job(matchInput(row, week, excludedTemplates(state)));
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
    if (!(await saveReview(CreativeProduct, row, state))) return;
    row.revision++;
  }

  const match = plan.initialMatch ?? plan.rematch;
  const triage = plan.triage;
  const candidates = usableCandidates(state).filter((candidate) => candidate.status === "generating");
  const [matched, rendered, triaged] = await Promise.all([
    match ? runJobs(context.oasis, "matchmaker", [match]) : new Map(),
    candidates.length ? runJobs(context.oasis, "creator", candidates.map(({ request }) => request)) : new Map(),
    triage && context.oasis.triageConfigured ? runJobs(context.oasis, "triage", [triage], 15_000) : new Map(),
  ]);
  if (!matched.size && !rendered.size && !triaged.size) return Boolean(workPending(state));

  const matchResult = match && matched.get(match.id);
  if (matchResult) {
    const key = plan.initialMatch ? "initialMatch" : "rematch";
    if (matchResult.done) {
      const matches = readMatches(matchResult.value, week.templates, excludedTemplates(state));
      if (matches) plan.matches = matches;
      delete plan[key];
      if (key === "initialMatch" && !matches) plan.failed = true;
    } else plan[key] = matchResult;
  }

  for (const candidate of candidates) {
    const result = rendered.get(candidate.id);
    if (!result) continue;
    if (!result.done) {
      candidate.request = result;
      continue;
    }
    const design = readCreative(result.value);
    const template = week.templates.find(({ id }) => id === candidate.templateId);
    // If both prewarmed takes picked the same composition, make the fallback visually distinct.
    const sibling = plan.candidates.find((item) =>
      item.id !== candidate.id && item.templateId === candidate.templateId && item.creative
    );
    if (design && sibling?.creative.design.layout === design.layout) {
      design.layout = design.layout === "split" ? "editorial" : "split";
    }
    candidate.status = design ? "ready" : "failed";
    if (design) candidate.creative = {
      id: candidate.id, week: week.week, templateId: candidate.templateId, template: template.name,
      imageUrl: candidate.request.payload.product.image.url, design, sourceUrls: template.sources,
      offer: candidate.request.payload.product.price,
    };
    delete candidate.request;
  }

  const triageResult = triage && triaged.get(triage.id);
  if (triageResult?.done) {
    delete plan.triage;
    applyTriage(state, triage, readTriage(triageResult.value));
  } else if (triageResult) plan.triage = triageResult;

  if (!plan.initialMatch) {
    plan.candidates = fillCandidates(state, plan.matches);
    if (state.approved && !plan.matches.length && !plan.rematch) plan.closed = true;
    else finishIfExhausted(state, Date.now());
  }
  plan.workedAt = Date.now();
  await saveReview(CreativeProduct, row, state);
  return Boolean(workPending(state));
}

export async function continueProduct(context, productId) {
  const until = Date.now() + 16_000;
  while (await advanceProduct(context, productId)) {
    if (Date.now() >= until) return;
    await new Promise((resolve) => setTimeout(resolve, 1_200));
  }
}

export async function drainJobs(context) {
  const { CreativeWeek, CreativeProduct } = context.entities;
  const [pending, ready, records] = await Promise.all([
    CreativeWeek.filter({ status: "pending" }, "-week", 1),
    CreativeWeek.filter({ status: "ready" }, "-week", 100),
    listRows(CreativeProduct),
  ]);
  // This is called only from the scheduled worker. Review requests call advanceProduct directly.
  if (pending[0]) await advanceResearch(context, weekRow(pending[0]));
  if (!ready[0]) return { status: "awaiting_research" };
  const products = rankProducts(records.map(productRow)).filter(({ state }) => {
    const plan = state.plan;
    return !plan || (plan.week !== ready[0].week && (plan.closed || !plan.reviewId)) ||
      workPending(state);
  });
  products.sort((first, second) =>
    Number(!first.state.plan?.reviewId) - Number(!second.state.plan?.reviewId) ||
    (first.state.plan?.workedAt ?? 0) - (second.state.plan?.workedAt ?? 0)
  );
  const results = await Promise.allSettled(products.slice(0, 8).map(({ id }) => advanceProduct(context, id, ready)));
  const failed = results.filter(({ status }) => status === "rejected");
  if (failed.length) console.error(`Stockroom worker: ${failed.length} product jobs failed`);
  return { status: "processed", worked: results.length, failed: failed.length };
}
