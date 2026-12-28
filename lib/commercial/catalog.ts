// Catálogo comercial — referências INTERNAS (Plano Diretor §2). Nunca mostrar
// preço por módulo ao prospect. Horizontal: nada aqui depende de nicho.
export const CATALOG_VERSION = "2027-01";

export const SOLUTIONS = {
  PERFORMANCE: { name: "Qarvon Performance", recurring: true },
  SETUP: { name: "Qarvon Setup", recurring: false },
  COMMERCIAL: { name: "Qarvon Comercial", recurring: false },
  INTELLIGENCE: { name: "Qarvon Intelligence", recurring: false },
} as const;
export type SolutionKey = keyof typeof SOLUTIONS;

export const MODULES = [
  { key: "traffic", solution: "PERFORMANCE", reference: 1500, name: "Gestão de aquisição em uma plataforma", client: "Planejamento, configuração, monitoramento, otimização das campanhas e relatório semanal.", limit: "Não inclui produção irrestrita nem consultoria comercial." },
  { key: "second_platform", solution: "PERFORMANCE", reference: 250, name: "Segunda plataforma de mídia", client: "Gestão de um segundo canal quando estratégia, verba e mensuração justificarem.", limit: "Não se divide verba pequena apenas para ter dois canais." },
  { key: "creatives", solution: "PERFORMANCE", reference: 250, name: "Criativos estratégicos", client: "Peças estáticas, roteiros, orientação remota e edição de materiais enviados, conforme a necessidade dos testes.", limit: "Não inclui captação presencial, design sob demanda ou social media. Depende de aprovação e material do cliente." },
  { key: "landing_page", solution: "PERFORMANCE", reference: 150, name: "Página de conversão e manutenção", client: "Uma página principal de conversão e sua manutenção.", limit: "Páginas adicionais ou integrações complexas exigem novo escopo." },
  { key: "crm", solution: "PERFORMANCE", reference: 100, name: "CRM e inteligência", client: "Acompanhamento das oportunidades e leitura dos dados.", limit: "Somente após homologação, com limites e custos definidos." },
  { key: "sales_structure", solution: "PERFORMANCE", reference: 250, name: "Estruturação comercial", client: "Diagnóstico do atendimento, playbook, treinamento inicial e acompanhamento.", limit: "O atendimento e o fechamento continuam sendo do cliente." },
  { key: "setup_project", solution: "SETUP", reference: 1800, name: "Estruturação inicial (projeto)", client: "Auditoria, estrutura de conta, rastreamento, campanha inicial, ativos essenciais, 7 dias de acompanhamento e passagem de bastão.", limit: "Não é gestão recorrente nem promessa de resultado em uma semana." },
  { key: "commercial_project", solution: "COMMERCIAL", reference: 2000, name: "Estruturação comercial (projeto)", client: "Auditoria autorizada de atendimento, playbook, roteiros, cadência, treinamento ao vivo e plano de implementação.", limit: "Recorrência somente se necessária." },
  { key: "intelligence_study", solution: "INTELLIGENCE", reference: 297, name: "Estudo de inteligência (avulso)", client: "Diagnóstico ou estudo com entregável acionável.", limit: "Preço é hipótese a validar." },
] as const;
export type ModuleKey = (typeof MODULES)[number]["key"];

export const SCOPE_FLOOR_MONTHLY = 1500; // piso do Performance
export const TARGET_MARGIN = 0.7;

export const referenceFor = (keys: readonly string[]) =>
  MODULES.filter((m) => keys.includes(m.key)).reduce((s, m) => s + m.reference, 0);
