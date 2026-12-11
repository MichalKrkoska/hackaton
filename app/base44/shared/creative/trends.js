import { readTemplates } from "./agents.js";

export function trendCutoff() {
  return new Date(Date.now() - 14 * 86_400_000).toISOString();
}

export async function recentTrends(entity) {
  const records = await entity.filter({ last_seen: { $gte: trendCutoff() } }, "-last_seen", 60);
  const templates = records.map(({ template }) => JSON.parse(template));
  return (readTemplates({ templates }, { requireRanked: true, requireHook: true }) ?? [])
    .map(({ ads, ...pattern }) => ({ ...pattern, referenceAd: ads[0] }));
}

export async function saveTrends(entity, templates, lastSeen) {
  await entity.upsert(templates.map((template) => ({
    trend_key: template.id,
    template: JSON.stringify(template),
    last_seen: lastSeen,
  })), { key: "trend_key" });
}
