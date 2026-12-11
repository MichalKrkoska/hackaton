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
