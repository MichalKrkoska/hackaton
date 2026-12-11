const channels = [
  ["Vestiaire Collective", "UCR0__XnQxbfrF6xuUxA9o_A"],
  ["The RealReal", "UCjD1O1piK6HoiZ-70sfkHpg"],
  ["FASHIONPHILE", "UCpOYMOfj4jX2YMkY6RnNJ8w"],
];

function decodeXml(value) {
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return value.replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => entities[name]);
}

export function videoObservations(xml, publisher) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 8).flatMap(([, entry]) => {
    const id = entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
    const title = entry.match(/<title>([^<]+)<\/title>/)?.[1];
    const publishedAt = entry.match(/<published>([^<]+)<\/published>/)?.[1];
    const views = entry.match(/<media:statistics\b[^>]*\bviews="(\d+)"/)?.[1];
    if (!id || !title || !publishedAt || !Number.isFinite(Date.parse(publishedAt))) return [];
    return [{
      publisher, title: decodeXml(title).slice(0, 180), publishedAt,
      sourceUrl: `https://www.youtube.com/watch?v=${id}`,
      ...(views === undefined ? {} : { publicVideoViews: Number(views) }),
    }];
  });
}

export async function fetchPublicObservations() {
  const results = await Promise.allSettled(channels.map(async ([publisher, channelId]) => {
    const url = new URL("https://www.youtube.com/feeds/videos.xml");
    url.searchParams.set("channel_id", channelId);
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`Could not read the public feed for ${publisher}`);
    return videoObservations(await response.text(), publisher);
  }));
  return results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
}
