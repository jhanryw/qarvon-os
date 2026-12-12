import { computeDerivedMetrics } from "@/lib/meta-marketing/budget";
import { consolidateConversations } from "@/lib/meta-marketing/conversations";
import { costPerResult, type ConversationStats, type ResultResolution } from "@/lib/meta-marketing/results";
import type { AggregatedMetrics } from "@/lib/meta-marketing/types";
import type { ReportMetricValues } from "@/lib/meta-marketing/reports";
import type { ReportBuilderConfig } from "@/lib/meta-marketing/report-builder/types";
import { rankAds, type RankableAd } from "@/lib/meta-marketing/report-builder/ranking";
import { buildMetricLines } from "@/lib/meta-marketing/report-builder/format";

export interface EntityRowInput {
  id: string;
  name: string;
  status: string;
  metrics: AggregatedMetrics;
  // Parte de conversas dos conjuntos elegíveis; ausente/null = não aplicável.
  conv?: ConversationStats | null;
}

export interface BuildReportInput {
  clientName: string;
  accountName: string;
  currency: string;
  periodLabel: string;
  config: ReportBuilderConfig;
  accountCurrent: AggregatedMetrics;
  accountPrevious: AggregatedMetrics | null;
  campaigns: EntityRowInput[];
  adSets: (EntityRowInput & { campaignId: string; resolution?: ResultResolution })[];
  ads: (EntityRowInput & { adSetId: string })[];
  // Verba (opcional): só incluído quando includeBudgetInfo e um período
  // ativo existir para a conta — nunca inventado quando não há controle
  // de verba cadastrado.
  budgetSummaryText?: string;
}

// "Teve entrega no período" é definido, nesta implementação, como
// spend > 0 OU impressions > 0 nas métricas já agregadas da entidade —
// deliberadamente sem consultar ad_metrics_daily por entidade de novo
// (isso reintroduziria o risco do hotfix P0 em escala: milhares de
// consultas diárias por anúncio). Limitação documentada em
// docs/UX_AUDIT.md: não distingue "teve 1 dia de entrega" de "teve
// entrega todos os dias do período", só "teve ou não teve".
function hadDeliveryInPeriod(metrics: AggregatedMetrics): boolean {
  return metrics.spend > 0 || (metrics.impressions ?? 0) > 0;
}

function toReportMetricValues(
  metrics: AggregatedMetrics,
  options: { conv?: ConversationStats | null } = {},
): ReportMetricValues {
  const derived = computeDerivedMetrics(metrics);
  // Custo por conversa só da parte elegível (conv); sem conv = não aplicável.
  const cpConversation = options.conv ? costPerResult(options.conv.spend, options.conv.conversations) : null;
  return { ...metrics, ...derived, cpConversation };
}

function entityDisplayName(row: EntityRowInput): string {
  return row.name;
}

export interface BuildReportResult {
  title: string;
  text: string;
  rankedAdNames: string[];
  warnings: string[];
}

export function buildReport(input: BuildReportInput): BuildReportResult {
  const { config } = input;
  const warnings: string[] = [];

  let campaigns = input.campaigns;
  if (config.entityFilter.campaignMode === "SPECIFIC" && config.entityFilter.campaignIds.length > 0) {
    const wanted = new Set(config.entityFilter.campaignIds);
    campaigns = campaigns.filter((c) => wanted.has(c.id));
  }
  if (config.entityFilter.onlyActive) campaigns = campaigns.filter((c) => c.status === "ACTIVE");
  if (config.entityFilter.onlyWithDelivery) campaigns = campaigns.filter((c) => hadDeliveryInPeriod(c.metrics));

  const campaignIdSet = new Set(campaigns.map((c) => c.id));
  let adSets = input.adSets.filter((a) => campaignIdSet.has(a.campaignId));
  if (config.entityFilter.adSetMode === "SPECIFIC" && config.entityFilter.adSetIds.length > 0) {
    const wanted = new Set(config.entityFilter.adSetIds);
    adSets = adSets.filter((a) => wanted.has(a.id));
  }
  if (config.entityFilter.onlyActive) adSets = adSets.filter((a) => a.status === "ACTIVE");
  if (config.entityFilter.onlyWithDelivery) adSets = adSets.filter((a) => hadDeliveryInPeriod(a.metrics));

  const adSetIdSet = new Set(adSets.map((a) => a.id));
  const ads = input.ads.filter((ad) => adSetIdSet.has(ad.adSetId));

  // Custo por conversa consolidado = Σ investimento ÷ Σ conversas apenas
  // dos CONJUNTOS cuja meta é conversas (nunca média de custos, nunca
  // investimento de conjuntos de outras metas; um único nível, sem somar
  // campanha + conjunto). Sem comparação no texto: o detalhamento por
  // conjunto do período anterior não é recebido pelo construtor.
  const consolidated = consolidateConversations(
    adSets.map((a) => ({ resolution: a.resolution ?? { status: "UNKNOWN" as const }, metrics: a.metrics })),
  );
  const currentValues = toReportMetricValues(input.accountCurrent, { conv: { spend: consolidated.spendConsidered, conversations: consolidated.withDataCount > 0 ? consolidated.results : null } });
  const previousValues =
    config.includeComparison && input.accountPrevious
      ? toReportMetricValues(input.accountPrevious, { conv: null })
      : null;

  const lines: string[] = [];
  lines.push(config.useEmoji ? `📊 *${config.title}*` : config.title);
  lines.push(`${input.clientName} — ${input.accountName}`);
  lines.push(`Período: ${input.periodLabel}`);
  lines.push("");

  for (const block of config.blocks) {
    if (!block.enabled) continue;

    if (block.id === "SUMMARY") {
      lines.push(config.useEmoji ? `*${block.title}* 📈` : `*${block.title}*`);
      for (const metricLine of buildMetricLines(block.metrics, currentValues, previousValues, input.currency)) {
        lines.push(`• ${metricLine.label}: ${metricLine.text}`);
      }
      lines.push("");
    }

    if (block.id === "CAMPAIGNS") {
      lines.push(config.useEmoji ? `*${block.title}* 🎯` : `*${block.title}*`);
      if (campaigns.length === 0) {
        lines.push("Nenhuma campanha elegível neste período com os filtros atuais.");
      }
      for (const campaign of campaigns) {
        const values = toReportMetricValues(campaign.metrics, { conv: campaign.conv });
        const parts = buildMetricLines(block.metrics, values, null, input.currency).map((m) => `${m.label}: ${m.text}`);
        lines.push(`• ${entityDisplayName(campaign)} — ${parts.join(" | ")}`);
      }
      lines.push("");
    }

    if (block.id === "ADSETS") {
      lines.push(config.useEmoji ? `*${block.title}* 🗂️` : `*${block.title}*`);
      if (adSets.length === 0) {
        lines.push("Nenhum conjunto de anúncios elegível neste período com os filtros atuais.");
      }
      for (const adSet of adSets) {
        const values = toReportMetricValues(adSet.metrics, { conv: adSet.conv });
        const parts = buildMetricLines(block.metrics, values, null, input.currency).map((m) => `${m.label}: ${m.text}`);
        lines.push(`• ${entityDisplayName(adSet)} — ${parts.join(" | ")}`);
      }
      lines.push("");
    }

    if (block.id === "RANKING") {
      lines.push(config.useEmoji ? `*${block.title}* 🏆` : `*${block.title}*`);
      const rankable: RankableAd[] = ads;
      const ranked = rankAds(rankable, config.ranking, (adId) => {
        const ad = ads.find((a) => a.id === adId);
        return ad ? hadDeliveryInPeriod(ad.metrics) : false;
      });
      if (ranked.length === 0) {
        lines.push("Nenhum anúncio elegível para o ranking com os filtros/critérios atuais.");
      }
      ranked.forEach((ad, index) => {
        const values = toReportMetricValues(ad.metrics, { conv: ad.conv });
        const parts = buildMetricLines(block.metrics, values, null, input.currency).map((m) => `${m.label}: ${m.text}`);
        lines.push(`${index + 1}. ${entityDisplayName(ad)} — ${parts.join(" | ")}`);
      });
      lines.push("");
    }

    if (block.id === "NOTES") {
      if (config.notes.trim()) {
        lines.push(config.useEmoji ? `*Observações* 📝` : "*Observações*");
        lines.push(config.notes.trim());
        lines.push("");
      }
      if (config.optimizationsPerformed.trim()) {
        lines.push(config.useEmoji ? `*Otimizações realizadas* 🔧` : "*Otimizações realizadas*");
        lines.push(config.optimizationsPerformed.trim());
        lines.push("");
      }
    }
  }

  if (config.includeBudgetInfo && input.budgetSummaryText) {
    lines.push(config.useEmoji ? `*Verba* 💰` : "*Verba*");
    lines.push(input.budgetSummaryText);
    lines.push("");
  } else if (config.includeBudgetInfo) {
    warnings.push("Nenhum período de verba ativo encontrado para esta conta — seção de verba omitida.");
  }

  const rankedBlock = config.blocks.find((b) => b.id === "RANKING" && b.enabled);
  const rankedAdNames = rankedBlock
    ? rankAds(ads, config.ranking, (adId) => {
        const ad = ads.find((a) => a.id === adId);
        return ad ? hadDeliveryInPeriod(ad.metrics) : false;
      }).map((ad) => ad.name)
    : [];

  return {
    title: config.title,
    text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd(),
    rankedAdNames,
    warnings,
  };
}
