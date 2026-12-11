import { readTemplates } from "../../shared/creative/agents.js";
import { adminContext, failure, reply } from "../../shared/creative/runtime.ts";
import { weekRow } from "../../shared/creative/store.js";

export default async function researchStatus(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
  try {
    const { entities, oasis } = await adminContext(request);
    const [[latest], trendRows] = await Promise.all([
      entities.CreativeWeek.filter({}, "-week", 1),
      entities.CreativeTrend.filter({ last_seen: { $gte: new Date(Date.now() - 45 * 86_400_000).toISOString() } }, "-last_seen", 40)
        .catch(() => null),
    ]);
    if (!latest) return reply({ status: "idle", configured: oasis.configured, references: [] });
    const current = weekRow(latest);
    const [lastCompleted] = latest.status === "ready"
      ? [latest]
      : await entities.CreativeWeek.filter({ status: "ready" }, "-week", 1);
    const completed = lastCompleted ? weekRow(lastCompleted) : null;
    const recent = trendRows?.flatMap(row => {
      try { return [JSON.parse(row.template)]; } catch { return []; }
    });
    const templates = readTemplates({ templates: recent }) ?? readTemplates({ templates: completed?.templates }) ?? [];
    const status = current.request ? current.request.submitted ? "running" : "queued"
      : latest.status === "ready" ? "completed"
      : latest.status === "failed" ? "failed" : "queued";
    return reply({
      status,
      configured: oasis.configured,
      checkedAt: trendRows?.[0]?.last_seen ?? lastCompleted?.updated_date ?? null,
      references: templates.map(template => ({
        id: template.id,
        title: template.name,
        signal: template.evidence,
        pattern: template.pattern,
        sources: template.sources,
      })),
    });
  } catch (error) {
    return failure(error);
  }
}
