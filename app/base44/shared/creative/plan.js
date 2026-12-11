const THREE_DAYS = 3 * 86_400_000;
const WARM_COUNT = 3;

export const DESIGN_VERSION = 3;

export function latestVote(state, reviewId, creativeId) {
  return (state.votes ?? []).findLast((vote) => vote.reviewId === reviewId && vote.creativeId === creativeId);
}

export function rejectionCounts(state) {
  const votes = state.votes ?? [];
  const counts = new Map();
  for (const vote of votes) {
    if (vote.reviewId !== state.plan?.reviewId || vote.action !== "reject_creative") continue;
    counts.set(vote.templateId, (counts.get(vote.templateId) ?? 0) + 1);
  }
  return counts;
}

export function usableCandidates(state) {
  if (!state.plan || state.plan.closed) return [];
  const rejected = rejectionCounts(state);
  return state.plan.candidates.filter((candidate) =>
    ["queued", "generating", "ready"].includes(candidate.status) &&
    (candidate.id === state.plan.currentId ||
      ((rejected.get(candidate.templateId) ?? 0) < 2 &&
        !state.plan.retiredTemplates?.includes(candidate.templateId)))
  );
}

export function fillCandidates(state, matches) {
  const plan = state.plan;
  const candidates = [...plan.candidates];
  if (plan.designMatch) return candidates;
  const currentBatch = (candidate) => !plan.refreshingDesigns || candidate.designVersion === plan.designVersion;
  let count = usableCandidates(state).filter(currentBatch).length;
  for (const match of matches) {
    const used = candidates.filter((candidate) => candidate.templateId === match.templateId && currentBatch(candidate));
    const rejected = rejectionCounts(state).get(match.templateId) ?? 0;
    if (count >= WARM_COUNT) break;
    if (rejected >= 2 || plan.retiredTemplates?.includes(match.templateId)) continue;

    if (match.concept) {
      if (used.some(({ conceptBrief }) => conceptBrief?.concept === match.concept)) continue;
      candidates.push({
        id: crypto.randomUUID(), templateId: match.templateId, reason: match.reason,
        conceptBrief: { concept: match.concept, hook: match.hook, visualBrief: match.visualBrief },
        variant: used.length, status: "queued", designVersion: plan.designVersion,
      });
      count++;
      continue;
    }

    for (let variant = used.length; variant < 2 && count < WARM_COUNT; variant++) {
      candidates.push({
        id: crypto.randomUUID(), templateId: match.templateId, reason: match.reason,
        variant, status: "queued", designVersion: plan.designVersion,
      });
      count++;
    }
  }
  return candidates;
}

export function preferenceSummary(products) {
  const totals = new Map();
  for (const { state } of products) {
    for (const vote of state.votes ?? []) {
      if (vote.action === "hide_product" || !vote.style) continue;
      const key = `${vote.layout} · ${vote.style.toLowerCase()}`;
      const count = totals.get(key) ?? { style: key, yes: 0, no: 0 };
      count[vote.action === "approve" ? "yes" : "no"]++;
      totals.set(key, count);
    }
  }
  return [...totals.values()].sort((a, b) => (b.yes + b.no) - (a.yes + a.no)).slice(0, 24);
}

export function decide(state, creative, action, now, triageEnabled = false) {
  const plan = { ...state.plan, currentId: null };
  const vote = {
    action, reviewId: plan.reviewId, creativeId: creative.id, templateId: creative.templateId,
    layout: creative.design.layout, style: creative.design.style,
    headline: creative.design.headline, at: now,
    ...(creative.storyColorway ? { colorway: creative.storyColorway } : {}),
    ...(Number.isInteger(creative.reviewVariation) ? { reviewVariation: creative.reviewVariation } : {}),
  };
  const next = { ...state, plan, votes: [...(state.votes ?? []).slice(-79), vote] };
  if (action === "hide_product") {
    next.hidden = true;
    plan.closed = true;
  } else if (action === "approve") {
    next.approved = { ...creative, approvedAt: now };
    plan.closed = true;
  } else {
    plan.candidates = plan.candidates.map((candidate) =>
      candidate.id === creative.id ? { ...candidate, status: "rejected" } : candidate
    );
    const rejected = rejectionCounts(next).get(creative.templateId) ?? 0;
    if (rejected >= 2 && !plan.rematchUsed) plan.rematchNeeded = true;
    if (triageEnabled) {
      plan.triage = {
        id: crypto.randomUUID(), createdAt: now,
        templateId: creative.templateId,
        payload: {
          rejected: { template: creative.template, ...vote },
          recentVotes: next.votes.slice(-5),
          approvedStyle: state.approved?.design.style ?? null,
        },
      };
    }
    plan.candidates = fillCandidates(next, plan.matches);
    finishIfExhausted(next, now);
  }
  return next;
}

export function finishIfExhausted(state, now) {
  if (state.plan.triage || state.plan.researchGap || state.plan.rematchNeeded || state.plan.rematch ||
      state.plan.designMatch || usableCandidates(state).length) return;
  state.plan.closed = true;
  state.cooldownUntil = now + THREE_DAYS;
}

export function applyTriage(state, job, decision) {
  const { plan } = state;
  const { templateId } = job;
  if (!decision) return;
  plan.lastTriage = decision;

  if (decision.issue === "template") {
    plan.retiredTemplates = [...new Set([...(plan.retiredTemplates ?? []), templateId])];
    plan.candidates = plan.candidates.map((candidate) =>
      candidate.templateId === templateId && candidate.id !== plan.currentId && candidate.status !== "rejected"
        ? { ...candidate, status: "retired", request: undefined }
        : candidate
    );
    if (!plan.rematchUsed) plan.rematchNeeded = true;
    plan.candidates = fillCandidates(state, plan.matches);
    const next = usableCandidates(state).find(({ status }) => status === "queued");
    if (next) next.direction = decision.direction;
    else plan.nextDirection = decision.direction;
    return;
  }

  const candidates = plan.candidates.filter((candidate) => candidate.templateId === templateId);
  const queued = candidates.find(({ status }) => status === "queued");
  if (queued) queued.direction = decision.direction;
  else if (candidates.length < 3 && (rejectionCounts(state).get(templateId) ?? 0) < 2) {
    const match = plan.matches.find((item) => item.templateId === templateId);
    if (match && !plan.retiredTemplates?.includes(templateId)) {
      plan.candidates.push({
        id: crypto.randomUUID(), templateId, reason: match.reason, direction: decision.direction,
        variant: candidates.length, status: "queued", designVersion: plan.designVersion,
      });
    }
  }
}
