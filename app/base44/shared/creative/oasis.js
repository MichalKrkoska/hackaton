const API_ROOT = "https://api.joinoasis.com/api/v1";

export async function oasisRequest(apiKey, path, body) {
  const response = await fetch(API_ROOT + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) throw new Error(`Oasis returned HTTP ${response.status}`);
  return response.json();
}


import { agentPrompt } from "./agents.js";

export function oasisClient(getSecret) {
  const apiKey = getSecret("OASIS_API_KEY");
  const core = ["researcher", "matchmaker", "creator"];
  const targets = Object.fromEntries([...core, "triage"].map((role) => [
    role, {
      agent: getSecret(`OASIS_${role.toUpperCase()}_ID`),
      room: getSecret(`OASIS_${role.toUpperCase()}_ROOM_ID`),
    },
  ]));

  function path(role) {
    return `/rooms/${encodeURIComponent(targets[role].room)}/messages`;
  }

  const hasTarget = (role) => targets[role].agent && targets[role].room;
  return {
    configured: Boolean(apiKey && core.every(hasTarget)),
    triageConfigured: Boolean(apiKey && hasTarget("triage")),
    async start(role, requestId, payload) {
      await oasisRequest(apiKey, path(role), {
        content: agentPrompt(role, requestId, payload),
        mentions: [targets[role].agent],
        idempotency_key: requestId,
      });
    },
    async replies(role, requests) {
      const found = new Map();
      function accept(message) {
        if (message.sender_type !== "agent" || typeof message.content !== "string") return;
        if (message.sender_id && message.sender_id !== targets[role].agent) return;
        try {
          const value = JSON.parse(message.content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
          if (requests.has(value?.requestId) && !found.has(value.requestId)) found.set(value.requestId, value);
        } catch {
          // Oasis can send progress updates before the JSON result.
        }
      }
      let before = null;
      for (let page = 0; page < 5 && found.size < requests.size; page++) {
        const query = new URLSearchParams({ limit: "100" });
        if (before) query.set("before", before);
        const result = await oasisRequest(apiKey, `${path(role)}?${query}`);
        result.messages.forEach(accept);
        const roots = result.messages.filter(({ idempotency_key, reply_count }) =>
          reply_count > 0 && requests.has(idempotency_key) && !found.has(idempotency_key)
        );
        await Promise.allSettled(roots.map(async ({ id }) => {
          const room = encodeURIComponent(targets[role].room);
          const thread = await oasisRequest(apiKey, `/rooms/${room}/threads/${encodeURIComponent(id)}`);
          thread.replies.messages.forEach(accept);
        }));
        if (!result.has_more || !result.oldest_cursor || result.oldest_cursor === before) break;
        before = result.oldest_cursor;
      }
      return found;
    },
  };
}
