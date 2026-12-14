import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import type { Contract } from "@/lib/contracts/queries";

// Preenche os placeholders {{campo}} do modelo com os dados do contrato e
// do cliente — nunca o inverso (o texto do modelo nunca é alterado aqui).
// "Por extenso" do valor não é gerado (converter número em texto por
// extenso em PT-BR é um problema não trivial, CLAUDE.md §13/§17): o mesmo
// valor formatado é usado nas duas posições do modelo.
function formatMoney(value: string | number | null): string {
  if (value === null) return "(valor não informado)";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDate(value: string | null): string {
  if (!value) return "(data não informada)";
  return new Date(`${value}T00:00:00`).toLocaleDateString("pt-BR");
}

export interface ContractRenderClient {
  trade_name: string;
  legal_name: string | null;
  tax_id: string | null;
}

// Dados da CONTRATADA (a própria Qarvon) — opcional por compatibilidade:
// modelos existentes têm "JOBS EMPREENDIMENTOS" fixo no texto da cláusula
// (não um placeholder), então nenhum contrato já gerado é afetado; um
// modelo editado para usar {{contratada_razao_social}}/{{contratada_cnpj}}
// passa a refletir os dados cadastrados em Configurações → Organização
// (lib/organizations), nunca duplicados em outra tabela.
export interface ContractRenderOrganization {
  name: string;
  legal_name: string | null;
  tax_id: string | null;
  timezone?: string | null;
}

export function buildPlaceholders(
  contract: Contract,
  client: ContractRenderClient,
  organization?: ContractRenderOrganization,
): Record<string, string> {
  const valorFormatado = formatMoney(contract.monthly_value ?? contract.total_value);

  const clausulaMultaRescisoria = contract.termination_fee_percent
    ? `Em caso de rescisão antecipada por parte da CONTRATANTE, será devida multa equivalente a ${Number(contract.termination_fee_percent).toLocaleString("pt-BR")}% sobre o valor restante do contrato.`
    : "Não há multa rescisória específica além dos valores proporcionais já previstos nesta cláusula.";

  const clausulaRenovacao = contract.auto_renew
    ? `Este contrato será renovado automaticamente por períodos iguais, salvo manifestação em contrário de qualquer das partes com ${contract.renewal_notice_days ?? 30} dias de antecedência.`
    : "Este contrato não se renova automaticamente, podendo ser prorrogado mediante novo acordo entre as partes.";

  return {
    contratante_razao_social: client.legal_name || client.trade_name,
    contratante_cnpj: client.tax_id || "(CNPJ não informado)",
    contratada_razao_social: organization
      ? organization.legal_name || organization.name
      : "(razão social da organização não configurada)",
    contratada_cnpj: organization
      ? organization.tax_id || "(CNPJ não informado)"
      : "(CNPJ da organização não configurado)",
    valor_mensal: valorFormatado,
    valor_mensal_extenso: valorFormatado,
    dia_vencimento: contract.billing_day ? String(contract.billing_day) : "(dia não informado)",
    forma_pagamento: contract.payment_method || "via transferência bancária ou PIX",
    aviso_rescisao_dias: String(contract.termination_notice_days ?? 30),
    clausula_multa_rescisoria: clausulaMultaRescisoria,
    data_inicio: formatDate(contract.starts_at),
    data_fim: formatDate(contract.ends_at),
    prazo_meses: contract.term_months ? String(contract.term_months) : "(prazo não informado)",
    clausula_renovacao: clausulaRenovacao,
    cidade_assinatura: "Natal/RN",
    data_assinatura: new Date().toLocaleDateString("pt-BR", { timeZone: organization?.timezone ?? DEFAULT_TIMEZONE }),
  };
}

export function applyPlaceholders(body: string, placeholders: Record<string, string>): string {
  return body.replace(/\{\{(\w+)\}\}/g, (match, key: string) => placeholders[key] ?? match);
}

// Lista fechada de placeholders que o sistema sabe preencher (mesmas
// chaves de buildPlaceholders) — usada tanto para mostrar ao usuário
// "variáveis disponíveis" ao editar um modelo quanto para detectar, na
// geração da minuta, um placeholder que não será substituído por nada
// (cláusula_renovacao, clausula_multa_rescisoria incluídas: são sempre
// preenchidas, mesmo que com o texto "sem..." — nunca ficam vazias).
export const KNOWN_PLACEHOLDER_KEYS = [
  "contratante_razao_social",
  "contratante_cnpj",
  "contratada_razao_social",
  "contratada_cnpj",
  "valor_mensal",
  "valor_mensal_extenso",
  "dia_vencimento",
  "forma_pagamento",
  "aviso_rescisao_dias",
  "clausula_multa_rescisoria",
  "data_inicio",
  "data_fim",
  "prazo_meses",
  "clausula_renovacao",
  "cidade_assinatura",
  "data_assinatura",
] as const;

export function findUnknownPlaceholders(body: string): string[] {
  const matches = body.matchAll(/\{\{(\w+)\}\}/g);
  const found = new Set<string>();
  for (const match of matches) {
    const key = match[1];
    if (!(KNOWN_PLACEHOLDER_KEYS as readonly string[]).includes(key)) {
      found.add(key);
    }
  }
  return [...found];
}

// Depois da substituição, nenhum {{...}} deve sobrar no texto final —
// sobrar significa um placeholder desconhecido no modelo (erro de
// digitação ou cláusula nova sem suporte em buildPlaceholders), nunca
// deve virar minuta/PDF silenciosamente (CLAUDE.md §7, não aproximar).
export function findUnresolvedPlaceholders(renderedBody: string): string[] {
  const matches = renderedBody.matchAll(/\{\{(\w+)\}\}/g);
  return [...new Set([...matches].map((m) => m[1]))];
}

export interface RenderedSection {
  heading: string;
  body: string;
}

export function renderContractSections(
  sections: Array<{ heading: string; body: string }>,
  contract: Contract,
  client: ContractRenderClient,
  organization?: ContractRenderOrganization,
): RenderedSection[] {
  const placeholders = buildPlaceholders(contract, client, organization);
  return sections.map((section) => ({
    heading: section.heading,
    body: applyPlaceholders(section.body, placeholders),
  }));
}
