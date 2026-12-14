// Checklist da virada financeira. Puro: o que dá para medir é medido; o que é
// julgamento (revisão) depende de confirmação do ADMIN.
export const CHECKLIST_MANUAL = [
  "CONTRACTS", "RECURRING_REVENUE", "RECURRING_EXPENSE", "OLD_RECEIVABLES", "OLD_PAYABLES", "CATEGORIES",
] as const;
export type ManualItem = (typeof CHECKLIST_MANUAL)[number];

export interface ChecklistFacts {
  accounts: number;
  accountsWithOpening: number;
  activeContracts: number;
  contractsWithoutEnd: number;
  recurringRevenue: number;
  recurringExpense: number;
  oldReceivables: number;
  oldPayables: number;
  categories: number;
  ltvClients: number;
  ltvCovered: number;
  jobs: Array<{ name: string; ok: boolean; detail: string }> | null;
}

export interface ChecklistItem {
  key: string;
  label: string;
  detail: string;
  done: boolean;
  manual: ManualItem | null;
  href: string;
}

export function buildChecklist(facts: ChecklistFacts, confirmed: string[]): ChecklistItem[] {
  const manual = (key: ManualItem, label: string, detail: string, href: string): ChecklistItem => ({
    key, label, detail, href, manual: key, done: confirmed.includes(key),
  });
  return [
    {
      key: "OPENING", label: "Saldos de abertura cadastrados", manual: null, href: "/financeiro/contas",
      detail: `${facts.accountsWithOpening} de ${facts.accounts} contas ativas`,
      done: facts.accounts > 0 && facts.accountsWithOpening === facts.accounts,
    },
    manual("CONTRACTS", "Contratos ativos revisados",
      `${facts.activeContracts} recorrentes ativos, ${facts.contractsWithoutEnd} sem término`, "/clientes"),
    manual("RECURRING_REVENUE", "Receitas recorrentes configuradas",
      `${facts.recurringRevenue} recorrências ativas fora de contratos`, "/financeiro/recorrencias"),
    manual("RECURRING_EXPENSE", "Despesas recorrentes configuradas",
      `${facts.recurringExpense} recorrências ativas`, "/financeiro/recorrencias"),
    manual("OLD_RECEIVABLES", "Recebíveis antigos cadastrados",
      `${facts.oldReceivables} em aberto com competência anterior a 2027`, "/financeiro/importar"),
    manual("OLD_PAYABLES", "Obrigações antigas cadastradas",
      `${facts.oldPayables} em aberto com competência anterior a 2027`, "/financeiro/importar"),
    {
      key: "LTV", label: "LTV histórico preenchido", manual: null, href: "/financeiro/importar",
      detail: `${facts.ltvCovered} de ${facts.ltvClients} clientes ativos anteriores a 2027`,
      done: facts.ltvCovered === facts.ltvClients,
    },
    manual("CATEGORIES", "Categorias revisadas", `${facts.categories} categorias ativas`, "/financeiro/contas"),
    {
      key: "JOBS", label: "Jobs ativos", manual: null, href: "/cockpit",
      detail: facts.jobs
        ? facts.jobs.map((j) => `${j.name}: ${j.detail}`).join(" · ")
        : "Sem acesso às execuções (requer acesso executivo).",
      done: !!facts.jobs && facts.jobs.every((j) => j.ok),
    },
  ];
}
