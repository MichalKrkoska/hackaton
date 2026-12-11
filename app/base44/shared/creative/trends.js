export function trendCutoff() {
  return new Date(Date.now() - 14 * 86_400_000).toISOString();
}

export async function recentTrends(entity) {
  const records = await entity.filter({ last_seen: { $gte: trendCutoff() } }, "-last_seen", 60);
  return [...new Map(records.map(({ trend_key, template }) => {
    const { ads, ...pattern } = JSON.parse(template);
    return [trend_key, pattern];
  })).values()];
}

export async function saveTrends(entity, templates, lastSeen) {
  await entity.upsert(templates.map((template) => ({
    trend_key: template.id,
    template: JSON.stringify(template),
    last_seen: lastSeen,
  })), { key: "trend_key" });
}
