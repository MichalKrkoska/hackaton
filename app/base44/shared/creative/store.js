export async function listRows(entity) {
  const rows = [];
  let skip = 0;
  while (true) {
    const page = await entity.filter({}, "created_date", 250, skip);
    rows.push(...page);
    if (page.length < 250) return rows;
    skip += page.length;
  }
}

export function productRow(row) {
  return { ...row, product: JSON.parse(row.snapshot), state: JSON.parse(row.review || "{}") };
}

export function weekRow(row) {
  return { ...row, ...JSON.parse(row.research) };
}

export async function compareAndSet(entity, row, fields) {
  const result = await entity.updateMany(
    { id: row.id, revision: row.revision },
    { $set: fields, $inc: { revision: 1 } },
  );
  return result.updated === 1;
}

export async function saveReview(entity, row, state) {
  return compareAndSet(entity, row, { review: JSON.stringify(state) });
}
