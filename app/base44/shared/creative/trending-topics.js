const FEED = "https://trends.google.com/trending/rss?geo=US";
const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function parseTrendingTopics(xml) {
  return Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/g)).slice(0, 15).flatMap(([, item]) => {
    const title = item.match(/<title>([^<]{1,200})<\/title>/)?.[1];
    const startedAt = item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1];
    if (!title || !startedAt || !Number.isFinite(Date.parse(startedAt))) return [];
    return [{
      topic: title.trim().replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => XML_ENTITIES[name]),
      startedAt: new Date(startedAt).toISOString(),
      searchVolume: Number(item.match(/<ht:approx_traffic>([\d,]+)\+?<\/ht:approx_traffic>/)?.[1]?.replace(/,/g, "")) || 0,
    }];
  });
}

export async function saveTrendingTopics(entity, topics, observedAt = new Date().toISOString()) {
  const rows = topics.filter(({ searchVolume }) => searchVolume > 0).map(({ topic, startedAt, searchVolume }) => ({
    lead_key: `google-us:${topic.toLowerCase()}`,
    kind: "search",
    topic,
    signal: `${searchVolume.toLocaleString("en-US")}+ estimated US searches`,
    signal_value: searchVolume,
    source_url: `https://trends.google.com/trending?geo=US&query=${encodeURIComponent(topic)}`,
    started_at: startedAt,
    last_seen: observedAt,
  }));
  if (rows.length) await entity.upsert([...new Map(rows.map((row) => [row.lead_key, row])).values()], { key: "lead_key" });
}

export async function storeResearchLeads(entity) {
  const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
  return entity.filter({ store_priority: { $gte: 1 }, last_seen: { $gte: cutoff } }, "-store_priority", 15);
}

export async function loadTrendingTopics() {
  try {
    const response = await fetch(FEED, {
      headers: { Accept: "application/rss+xml, application/xml, text/xml" },
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) return parseTrendingTopics(await response.text());
    console.warn("Google Trends feed returned", response.status);
    return [];
  } catch (error) {
    console.warn("Google Trends feed unavailable:", error instanceof Error ? error.message : "Unknown error");
    return [];
  }
}
