// Busca de nichos e nomes de etapas por modelo de funil. Puro.
import type { Niche } from "@/lib/growth/benchmarks";
import type { EntryUnit } from "@/lib/growth/engine";

export const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
export const slugify = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

// Todas as palavras buscadas precisam aparecer no nome, categoria ou sinônimos; nome começando pela busca vem primeiro.
export function searchNiches<T extends Pick<Niche, "name" | "category" | "synonyms">>(niches: T[], query: string, limit = 30): T[] {
  const q = normalize(query);
  if (!q) return niches.slice(0, limit);
  const words = q.split(/\s+/);
  const score = (n: T) => (normalize(n.name) === q ? 0 : normalize(n.name).startsWith(q) ? 1 : normalize(n.name).includes(q) ? 2 : n.synonyms.some((s) => normalize(s).includes(q)) ? 3 : 4);
  return niches.filter((n) => { const hay = normalize([n.name, n.category, ...n.synonyms].join(" ")); return words.every((w) => hay.includes(w)); })
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, "pt-BR")).slice(0, limit);
}

// Rótulos das etapas. Etapa sem referência não recebe taxa inventada: usa-se a conversão global.
export const FUNNELS: Record<string, { label: string; entry: EntryUnit; steps: string }> = {
  GENERIC: { label: "Genérico", entry: "LEAD", steps: "Leads → vendas" },
  CLINIC: { label: "Clínica", entry: "LEAD", steps: "Leads → avaliações → procedimentos" },
  LEGAL: { label: "Advocacia", entry: "LEAD", steps: "Leads → qualificação → consultas → contratos" },
  RETAIL: { label: "Varejo assistido", entry: "CONVERSATION", steps: "Conversas → atendimentos → compras" },
  QUOTE: { label: "Orçamento", entry: "LEAD", steps: "Leads → orçamentos → vendas" },
  ECOMMERCE: { label: "E-commerce", entry: "VISIT", steps: "Visitas → carrinhos → compras" },
  MEETING: { label: "Reunião", entry: "LEAD", steps: "Leads → reuniões → adesões" },
  REALESTATE: { label: "Imobiliário", entry: "LEAD", steps: "Leads → visitas → propostas → vendas" },
};
export const ENTRY_LABEL: Record<EntryUnit, { cost: string; plural: string }> = {
  LEAD: { cost: "Custo por lead", plural: "Leads" },
  CONVERSATION: { cost: "Custo por conversa iniciada", plural: "Conversas" },
  VISIT: { cost: "Custo por clique/visita", plural: "Visitas" },
  PURCHASE: { cost: "Custo por compra", plural: "Compras atribuídas" },
};
