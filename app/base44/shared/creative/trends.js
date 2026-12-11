export async function recentTrends(entity) {
  const since = new Date(Date.now() - 45 * 86_400_000).toISOString();
  const records = await entity.filter({ last_seen: { $gte: since } }, "-last_seen", 60);
  return [...new Map(records.map(({ trend_key, template }) => [trend_key, JSON.parse(template)])).values()];
}

export async function saveTrends(entity, templates, lastSeen) {
  await entity.upsert(templates.map((template) => ({
    trend_key: template.id,
    template: JSON.stringify(template),
    last_seen: lastSeen,
  })), { key: "trend_key" });
}
