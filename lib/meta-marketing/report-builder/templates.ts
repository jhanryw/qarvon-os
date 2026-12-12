import type { ReportBlockConfig, ReportBuilderConfig, ReportTemplateId } from "@/lib/meta-marketing/report-builder/types";

export const REPORT_TEMPLATE_LABELS: Record<ReportTemplateId, string> = {
  EXECUTIVE_SUMMARY: "Resumo executivo",
  CAMPAIGN_PERFORMANCE: "Desempenho por campanha",
  ADSET_PERFORMANCE: "Desempenho por conjunto",
  BEST_ADS: "Melhores anúncios",
  FULL_REPORT: "Relatório completo",
  CUSTOM_CONVERSIONS: "Conversões personalizadas",
  CUSTOM: "Personalizado",
};

// "Conversões personalizadas" nunca deve simular dados inexistentes
// (CLAUDE.md §7, instrução explícita do proprietário): fica indisponível
// até a integração de conversões customizadas da Meta existir
// (ETAPA 7 do roadmap). A UI usa esta constante para desabilitar a opção
// — nunca remove/esconde silenciosamente, para deixar claro que a
// funcionalidade é esperada, só ainda não implementada.
export const CUSTOM_CONVERSIONS_AVAILABLE = false;

function block(id: ReportBlockConfig["id"], title: string, metrics: ReportBlockConfig["metrics"]): ReportBlockConfig {
  return { id, title, enabled: true, metrics };
}

// Blocos padrão de cada modelo — todos customizáveis depois pelo usuário
// (adicionar/remover métrica, reordenar, incluir/excluir bloco); estes
// são só o PONTO DE PARTIDA, nunca uma estrutura textual única imposta
// (requisito explícito #7 da ETAPA 4).
function defaultBlocksFor(templateId: ReportTemplateId): ReportBlockConfig[] {
  switch (templateId) {
    case "EXECUTIVE_SUMMARY":
      return [block("SUMMARY", "Resumo geral", ["spend", "conversationsStarted", "cpConversation", "cpa"])];
    case "CAMPAIGN_PERFORMANCE":
      return [
        block("SUMMARY", "Resumo geral", ["spend", "conversationsStarted", "cpConversation", "cpa"]),
        block("CAMPAIGNS", "Campanhas", ["spend", "impressions", "conversationsStarted", "cpConversation", "purchases", "cpa"]),
      ];
    case "ADSET_PERFORMANCE":
      return [
        block("SUMMARY", "Resumo geral", ["spend", "conversationsStarted", "cpConversation", "cpa"]),
        block("ADSETS", "Conjuntos de anúncios", ["spend", "impressions", "conversationsStarted", "cpConversation", "purchases", "cpa"]),
      ];
    case "BEST_ADS":
      return [
        block("SUMMARY", "Resumo geral", ["spend", "conversationsStarted", "cpConversation", "cpa"]),
        block("RANKING", "Melhores anúncios", ["spend", "clicks", "conversationsStarted", "cpConversation", "ctr", "cpa"]),
      ];
    case "FULL_REPORT":
      return [
        block("SUMMARY", "Resumo geral", ["spend", "impressions", "clicks", "conversationsStarted", "cpConversation", "purchases", "cpa"]),
        block("CAMPAIGNS", "Campanhas", ["spend", "impressions", "conversationsStarted", "cpConversation", "purchases", "cpa"]),
        block("ADSETS", "Conjuntos de anúncios", ["spend", "impressions", "conversationsStarted", "cpConversation", "purchases", "cpa"]),
        block("RANKING", "Melhores anúncios", ["spend", "clicks", "conversationsStarted", "cpConversation", "ctr", "cpa"]),
        block("NOTES", "Observações", []),
      ];
    case "CUSTOM_CONVERSIONS":
      return [];
    case "CUSTOM":
      return [block("SUMMARY", "Resumo geral", ["spend", "conversationsStarted", "cpConversation", "cpa"])];
  }
}

export function defaultReportBuilderConfig(templateId: ReportTemplateId): ReportBuilderConfig {
  return {
    templateId,
    title: REPORT_TEMPLATE_LABELS[templateId],
    periodPreset: "PREVIOUS_WEEK",
    customSince: null,
    customUntil: null,
    includeComparison: true,
    entityFilter: {
      campaignMode: "ALL",
      campaignIds: [],
      adSetMode: "ALL",
      adSetIds: [],
      onlyActive: false,
      onlyWithDelivery: false,
    },
    blocks: defaultBlocksFor(templateId),
    ranking: {
      countMode: "TOP",
      topCount: 5,
      criterion: "SPEND_DESC",
      minInvestment: null,
      minResults: null,
      manualAdNames: [],
    },
    notes: "",
    optimizationsPerformed: "",
    includeBudgetInfo: false,
    useEmoji: true,
  };
}
