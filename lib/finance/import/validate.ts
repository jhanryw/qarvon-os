// Validação e duplicidades. Puro: a pré-visualização e a confirmação usam o mesmo.
import { PAYMENT_METHODS } from "@/lib/finance/entry-schemas";
import { parseDate, parseMoney, type Table } from "@/lib/finance/import/csv";
import { monthKey, runsInMonth } from "@/lib/finance/projection";
import { DEFAULT_CUTOFF } from "@/lib/finance/ltv";

export type ImportKind = "ENTRIES" | "OLD_TITLES" | "LTV" | "OPENING_BALANCES";

interface Field {
  key: string;
  label: string;
  required?: boolean;
  example: string;
}

const f = (key: string, example: string, required = false, label = key): Field => ({ key, label, required, example });
const TITLE_FIELDS = [
  f("tipo", "despesa", true), f("descricao", "Assinatura de software", true), f("valor", "1.234,56", true),
  f("competencia", "01/12/2026", true), f("vencimento", "10/12/2026", true), f("categoria", "Softwares e assinaturas", true),
  f("cliente", ""), f("contraparte", "Fornecedor X"), f("forma_pagamento", "Pix"), f("observacoes", ""),
];

export const IMPORT_KINDS: Record<ImportKind, { label: string; help: string; fields: Field[] }> = {
  ENTRIES: {
    label: "Lançamentos",
    help: "Receitas e despesas. Com conta e data_pagamento, entram já liquidadas.",
    fields: [...TITLE_FIELDS, f("conta", ""), f("data_pagamento", "")],
  },
  OLD_TITLES: {
    label: "Recebíveis e pagáveis antigos",
    help: "Só o que ainda está em aberto, com competência anterior a 2027. Não registra pagamento.",
    fields: TITLE_FIELDS,
  },
  LTV: {
    label: "LTV histórico",
    help: "Valor recebido antes da data de corte. Não cria receita nem movimenta caixa.",
    fields: [
      f("cliente", "Nome do cliente", true), f("valor", "15.000,00", true), f("origem", "Planilha 2026", true),
      f("data_corte", "01/01/2027"), f("inicio_relacionamento", "15/03/2025"), f("cac", ""), f("observacoes", ""),
    ],
  },
  OPENING_BALANCES: {
    label: "Saldos de abertura",
    help: "Saldo de cada conta no início da data informada.",
    fields: [f("conta", "Banco", true), f("saldo", "5.000,00", true), f("data", "01/01/2027")],
  },
};

export type FixKind = "category" | "client" | "account";
export type Fixes = Partial<Record<FixKind, Record<string, string>>>;

export interface Lookups {
  today: string;
  categories: Array<{ id: string; name: string; kind: "REVENUE" | "EXPENSE"; active: boolean }>;
  clients: Array<{ id: string; name: string; internal: boolean }>;
  accounts: Array<{ id: string; name: string; active: boolean; hasOpening: boolean }>;
  titles: Array<{ type: "REVENUE" | "EXPENSE"; amount: number; dueDate: string; description: string }>;
  contracts: Array<{ clientId: string; starts_at: string | null; ends_at: string | null }>; // recorrentes ativos
  ltv: Array<{ clientId: string; amount: number; cutoff: string }>;
}

export interface RowResult {
  row: number; // linha no arquivo (cabeçalho = 1)
  status: "VALID" | "INVALID" | "DUPLICATE";
  summary: string;
  messages: string[];
  payload: Record<string, unknown> | null;
}

export interface Validation {
  rows: RowResult[];
  unknown: Record<FixKind, string[]>;
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");
export const titleKey = (type: string, amount: number, due: string, description: string) =>
  `${type}|${Math.round(amount * 100)}|${due}|${norm(description)}`;

export function guessMapping(kind: ImportKind, headers: string[]): Record<string, string> {
  return Object.fromEntries(
    IMPORT_KINDS[kind].fields.flatMap((field) => {
      const found = headers.find((h) => norm(h).replace(/ /g, "_") === field.key);
      return found ? [[field.key, found]] : [];
    }),
  );
}

export function validateImport(
  kind: ImportKind,
  table: Table,
  mapping: Record<string, string>,
  lookups: Lookups,
  fixes: Fixes = {},
): Validation {
  const unknown: Record<FixKind, Set<string>> = { category: new Set(), client: new Set(), account: new Set() };
  const seen = new Set(lookups.titles.map((t) => titleKey(t.type, t.amount, t.dueDate, t.description)));
  const used = new Set<string>(); // cliente (LTV) ou conta (abertura) já visto no arquivo

  const rows = table.rows.map((cells, index): RowResult => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const get = (key: string) => cells[table.headers.indexOf(mapping[key])] ?? "";
    for (const field of IMPORT_KINDS[kind].fields) {
      if (field.required && !get(field.key)) errors.push(`Falta ${field.key}.`);
    }
    const money = (key: string) => {
      const raw = get(key);
      const value = raw ? parseMoney(raw) : null;
      if (raw && value === null) errors.push(`${key}: valor inválido "${raw}".`);
      return value;
    };
    const date = (key: string) => {
      const raw = get(key);
      const value = raw ? parseDate(raw) : null;
      if (raw && !value) errors.push(`${key}: data inválida "${raw}".`);
      return value;
    };
    // vínculos: nunca cria cadastro; nome desconhecido ou ambíguo pede correção
    function link<T extends { id: string; name: string }>(fix: FixKind, raw: string, options: T[]): T | null {
      if (!raw) return null;
      const chosen = fixes[fix]?.[raw];
      const matches = options.filter((o) => (chosen ? o.id === chosen : norm(o.name) === norm(raw)));
      if (matches.length === 1) return matches[0];
      unknown[fix].add(raw);
      errors.push(`${fix === "category" ? "Categoria" : fix === "client" ? "Cliente" : "Conta"} não encontrada: "${raw}".`);
      return null;
    }

    let payload: Record<string, unknown> | null = null;
    let summary = "";

    if (kind === "ENTRIES" || kind === "OLD_TITLES") {
      const rawType = norm(get("tipo"));
      const type = rawType === "receita" ? "REVENUE" : rawType === "despesa" ? "EXPENSE" : null;
      if (get("tipo") && !type) errors.push('tipo: use "receita" ou "despesa".');
      const description = get("descricao").slice(0, 500);
      const amount = money("valor");
      if (amount !== null && amount <= 0) errors.push("valor deve ser maior que zero.");
      const competence = date("competencia");
      const due = date("vencimento");
      const category = link("category", get("categoria"), lookups.categories.filter((c) => c.active && (!type || c.kind === type)));
      const client = link("client", get("cliente"), lookups.clients);
      if (client?.internal && type === "REVENUE") errors.push("Conta interna não recebe receita: deixe o cliente vazio.");
      const method = get("forma_pagamento");
      const code = Object.entries(PAYMENT_METHODS).find(([k, label]) => norm(label) === norm(method) || k === method.toUpperCase())?.[0];
      if (method && !code) errors.push(`forma_pagamento desconhecida: "${method}".`);
      const account = kind === "ENTRIES" ? link("account", get("conta"), lookups.accounts.filter((a) => a.active)) : null;
      const paidAt = kind === "ENTRIES" ? date("data_pagamento") : null;
      if (kind === "ENTRIES" && !!get("conta") !== !!get("data_pagamento")) errors.push("Para liquidar, informe conta e data_pagamento.");
      if (paidAt && paidAt > lookups.today) errors.push("data_pagamento não pode ser futura.");
      if (kind === "OLD_TITLES" && competence && competence >= DEFAULT_CUTOFF) errors.push("Antigo exige competência anterior a 2027.");

      summary = `${get("tipo")} · ${description} · ${get("valor")} · venc. ${get("vencimento")}`;
      if (!errors.length) {
        const key = titleKey(type!, amount!, due!, description);
        if (seen.has(key)) warnings.push("Já existe lançamento igual (tipo, valor, vencimento e descrição).");
        seen.add(key);
        if (
          type === "REVENUE" && client &&
          lookups.contracts.some((c) => c.clientId === client.id && runsInMonth(c, monthKey(competence!)))
        ) {
          warnings.push("Cliente tem contrato recorrente nesse mês: pode duplicar a mensalidade.");
        }
        payload = {
          type,
          entry: {
            description, amount, competence_date: competence, due_date: due, category_id: category!.id,
            client_id: client?.id ?? null, counterparty: get("contraparte").slice(0, 200) || null,
            payment_method: code ?? null, notes: get("observacoes").slice(0, 2000) || null,
          },
          account_id: paidAt ? account!.id : null,
          paid_at: paidAt,
        };
      }
    } else if (kind === "LTV") {
      const client = link("client", get("cliente"), lookups.clients);
      const amount = money("valor");
      const cac = money("cac");
      if ((amount ?? 0) < 0 || (cac ?? 0) < 0) errors.push("Valores não podem ser negativos.");
      const cutoff = date("data_corte") ?? DEFAULT_CUTOFF;
      const start = date("inicio_relacionamento");
      if (client?.internal) errors.push("Conta interna não tem LTV.");
      if (client && used.has(client.id)) errors.push("Cliente repetido no arquivo.");
      if (client) used.add(client.id);
      summary = `${get("cliente")} · ${get("valor")}`;
      if (!errors.length) {
        if (lookups.ltv.some((l) => l.clientId === client!.id)) warnings.push("Cliente já tem LTV histórico: será substituído.");
        payload = {
          client_id: client!.id, amount, cutoff_date: cutoff, source: get("origem").slice(0, 300),
          notes: get("observacoes").slice(0, 2000) || null, relationship_started_at: start, acquisition_cost: cac,
        };
      }
    } else {
      const account = link("account", get("conta"), lookups.accounts);
      const balance = money("saldo");
      const reference = date("data") ?? DEFAULT_CUTOFF;
      if (account && used.has(account.id)) errors.push("Conta repetida no arquivo.");
      if (account) used.add(account.id);
      summary = `${get("conta")} · ${get("saldo")} · ${reference.split("-").reverse().join("/")}`;
      if (!errors.length) {
        if (account!.hasOpening) warnings.push("Conta já tem saldo de abertura: será substituído.");
        payload = { account_id: account!.id, balance, date: reference };
      }
    }

    const row = index + 2;
    return {
      row,
      summary,
      status: errors.length ? "INVALID" : warnings.length ? "DUPLICATE" : "VALID",
      messages: errors.length ? errors : warnings,
      payload: payload ? { row, ...payload } : null,
    };
  });

  return {
    rows,
    unknown: { category: [...unknown.category], client: [...unknown.client], account: [...unknown.account] },
  };
}
