import { drainJobs, startWeek, syncCatalog } from "../../shared/creative/pipeline.js";
import { adminContext, failure, reply } from "../../shared/creative/runtime.ts";

export default async function creativeJobs(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
  try {
    const context = await adminContext(request);
    const { mode } = await request.json().catch(() => ({}));
    if (mode === "sync") return reply(await syncCatalog(context));
    if (mode !== "weekly" && mode !== "tick") return reply({ error: "Use sync, weekly, or tick." }, 400);
    if (!context.oasis.configured) return reply({ status: "awaiting_oasis_configuration" });
    return reply(await (mode === "weekly" ? startWeek(context) : drainJobs(context)));
  } catch (error) {
    return failure(error);
  }
}
