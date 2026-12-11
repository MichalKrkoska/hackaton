import { drainJobs, startWeek, syncCatalog } from "../../shared/creative/pipeline.js";
import { adminContext, failure, reply } from "../../shared/creative/runtime.ts";
import { runContinuous } from "../../shared/creative/worker.js";

export default async function creativeJobs(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
  try {
    const context = await adminContext(request);
    const { mode } = await request.json().catch(() => ({}));
    if (mode === "sync") return reply(await syncCatalog(context));
    if (!["research", "weekly", "tick", "continuous"].includes(mode)) {
      return reply({ error: "Unsupported worker mode." }, 400);
    }
    if (!context.oasis.configured) return reply({ status: "awaiting_oasis_configuration" });
    if (mode === "continuous") return reply(await runContinuous(context));
    return reply(await (mode === "tick" ? drainJobs(context) : startWeek(context)));
  } catch (error) {
    return failure(error);
  }
}
