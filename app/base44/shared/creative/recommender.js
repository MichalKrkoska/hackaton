import { usableCandidates } from "./plan.js";

const DAY = 86_400_000;

export function scoreProduct(product, shown, now = Date.now()) {
  const created = Date.parse(product.createdAt);
  const age = Number.isFinite(created) ? Math.max(0, Math.floor((now - created) / DAY)) : 0;
  return age - 7 * shown;
}

export function eligible(row, now = Date.now()) {
  return row.product.stock > 0 && row.product.image?.url && !row.state.hidden &&
    (row.state.cooldownUntil ?? 0) <= now;
}

export function rankProducts(rows, now = Date.now()) {
  return rows.filter((row) => eligible(row, now)).sort((a, b) =>
    scoreProduct(b.product, b.state.shown ?? 0, now) -
    scoreProduct(a.product, a.state.shown ?? 0, now) ||
    a.product.id.localeCompare(b.product.id)
  );
}

function readyCandidate(state) {
  const ready = usableCandidates(state).filter(({ status }) => status === "ready");
  return ready.find(({ id }) => id === state.plan?.currentId)
    ?? ready.find(({ creative }) => creative?.design.html)
    ?? ready.find(({ creative }) => creative?.design.artboard) ?? ready[0];
}

export function recommendReview(rows, rowId) {
  const products = rankProducts(rows);
  const ready = products.flatMap((row) => {
    const candidate = readyCandidate(row.state);
    return candidate ? [{ status: "ready", row, candidate }] : [];
  });
  return ready.find(({ row }) => row.id === rowId)
    ?? ready.find(({ row, candidate }) => row.state.plan.currentId === candidate.id)
    ?? ready.find(({ candidate }) => candidate.creative?.design.html)
    ?? ready.find(({ candidate }) => candidate.creative?.design.artboard)
    ?? ready.find(({ row }) => row.state.plan.reviewId)
    ?? ready[0]
    ?? { status: products.some(({ state }) => !state.plan?.closed) ? "not_ready" : "empty" };
}
