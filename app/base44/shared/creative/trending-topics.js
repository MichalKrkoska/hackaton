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
    }];
  });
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
