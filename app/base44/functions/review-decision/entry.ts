import { recordDecision } from "../../shared/creative/review.js";
import { adminContext, failure, reply } from "../../shared/creative/runtime.ts";

export default async function reviewDecision(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
  try {
    const context = await adminContext(request);
    const input = await request.json().catch(() => null);
    return reply(await recordDecision(context, input));
  } catch (error) {
    return failure(error);
  }
}
