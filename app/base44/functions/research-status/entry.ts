import { readTemplates } from "../../shared/creative/agents.js";
import { adminContext, failure, reply } from "../../shared/creative/runtime.ts";
import { weekRow } from "../../shared/creative/store.js";
import { trendCutoff } from "../../shared/creative/trends.js";

export default async function researchStatus(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
  try {
    const { entities, oasis } = await adminContext(request);
    const cutoff = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const [[latest], trendRows, searchLeads, campaignLeads] = await Promise.all([
      entities.CreativeWeek.filter({}, "-week", 1),
      entities.CreativeTrend.filter({ last_seen: { $gte: trendCutoff() } }, "-last_seen", 40)
        .catch(() => null),
      entities.CreativeResearchLead.filter({ kind: "search", last_seen: { $gte: cutoff(1) } }, "-signal_value", 10).catch(() => []),
      entities.CreativeResearchLead.filter({ kind: "campaign", last_seen: { $gte: cutoff(7) } }, "-last_seen", 10).catch(() => []),
    ]);
    const leads = [...searchLeads, ...campaignLeads].map(({ lead_key, topic, kind, signal, source_url, started_at }) =>
      ({ id: lead_key, topic, kind, signal, source: source_url, date: started_at })
    );
    if (!latest) return reply({ status: "idle", configured: oasis.configured, references: [], leads });
    const current = weekRow(latest);
    const [lastCompleted] = latest.status === "ready"
      ? [latest]
      : await entities.CreativeWeek.filter({ status: "ready" }, "-week", 1);
    const recent = trendRows?.flatMap(row => {
      try { return [JSON.parse(row.template)]; } catch { return []; }
    });
    const templates = readTemplates({ templates: recent }) ?? [];
    const status = current.request ? current.request.submitted ? "running" : "queued"
      : current.lastSearchStatus ?? (latest.status === "ready" ? "completed"
      : latest.status === "failed" ? "failed" : "queued");
    return reply({
      status,
      configured: oasis.configured,
      leads,
      checkedAt: current.lastSearchAt ?? trendRows?.[0]?.last_seen ?? lastCompleted?.updated_date ?? null,
      references: templates.map(template => ({
        id: template.id,
        title: template.name,
        signal: template.evidence,
        pattern: template.pattern,
        hook: template.hook ?? null,
        sources: template.sources,
        ads: template.ads ?? [],
      })),
    });
  } catch (error) {
    return failure(error);
  }
}
