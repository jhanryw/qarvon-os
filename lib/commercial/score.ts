// Score de qualificação (Plano Diretor §6). Puro e determinístico.
export const CRITERIA = [
  { key: "financial", label: "Capacidade financeira", weight: 25, rubric: ["Sem verba viável", "Verba incerta ou abaixo do mínimo", "Verba mínima definida", "Verba e fee confortáveis, confirmados"] },
  { key: "commercialOps", label: "Operação comercial", weight: 20, rubric: ["Ninguém atende", "Atendimento sem processo", "Atendimento com responsável", "Processo, registro e acompanhamento"] },
  { key: "economy", label: "Economia unitária", weight: 15, rubric: ["Desconhecida ou inviável", "Só ticket conhecido", "Ticket e margem estimados", "Ticket, margem e ciclo comprovados"] },
  { key: "authority", label: "Autoridade", weight: 10, rubric: ["Decisor desconhecido", "Decisor identificado, ausente", "Decisor participa, há outros", "Todos os decisores na conversa"] },
  { key: "urgency", label: "Urgência", weight: 10, rubric: ["Sem motivo para agir", "Interesse genérico", "Problema priorizado", "Prazo e consequência claros"] },
  { key: "capacity", label: "Capacidade de entrega", weight: 10, rubric: ["Não suporta mais vendas", "Folga incerta", "Folga estimada", "Folga confirmada em números"] },
  { key: "commitment", label: "Comprometimento", weight: 10, rubric: ["Não vai executar sua parte", "Disponibilidade vaga", "Aceita responsabilidades", "Responsáveis e prazos nomeados"] },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];

// Impedimentos sobrepõem a pontuação. NO_DECISION_MAKER é pendência de agenda, não recusa.
export const BLOCKERS = {
  NO_MINIMUM_STRUCTURE: "Sem verba mínima viável ou sem atendimento",
  IMPROPER_PROMISE: "Exige promessa de resultado indevida",
  UNLAWFUL_SCOPE: "Escopo ilícito ou vedado",
  NO_DECISION_PATH: "Sem caminho de decisão",
  NO_DECISION_MAKER: "Decisor ainda não participou (pendência)",
} as const;
export type BlockerKey = keyof typeof BLOCKERS;

export type Band = "PRIORITY" | "QUALIFIED" | "INVESTIGATE" | "LOW" | "BLOCKED" | "PENDING_DECISION_MAKER";
export const BAND_LABELS: Record<Band, string> = {
  PRIORITY: "Prioridade", QUALIFIED: "Qualificado", INVESTIGATE: "Investigar", LOW: "Baixa prioridade",
  BLOCKED: "Impedido", PENDING_DECISION_MAKER: "Pendente: decisor",
};

export type Grades = Partial<Record<CriterionKey, number | null>>;

export function computeScore(grades: Grades, blockers: readonly BlockerKey[] = []) {
  let total = 0;
  const missing: CriterionKey[] = [];
  for (const c of CRITERIA) {
    const g = grades[c.key];
    if (g === null || g === undefined) { missing.push(c.key); continue; }
    total += (c.weight * Math.min(3, Math.max(0, Math.trunc(g)))) / 3;
  }
  const score = Math.round(total * 10) / 10;
  let band: Band = score >= 80 ? "PRIORITY" : score >= 60 ? "QUALIFIED" : score >= 40 ? "INVESTIGATE" : "LOW";
  if (blockers.some((b) => b !== "NO_DECISION_MAKER")) band = "BLOCKED";
  else if (blockers.includes("NO_DECISION_MAKER")) band = "PENDING_DECISION_MAKER";
  return { score, band, missing };
}
