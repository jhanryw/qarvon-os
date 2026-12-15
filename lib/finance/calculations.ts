// Cálculos financeiros puros (sem banco, sem sessão): podem ser importados
// por Server e Client Components. Somas são feitas em centavos inteiros para
// não acumular erro de ponto flutuante (CLAUDE.md §8).
import type { DreResult, RevenueByCategory } from "@/lib/finance/metrics";

export function toCents(value: string | number | null | undefined): number {
  return Math.round(Number(value ?? 0) * 100);
}

export function sumMoney(values: Array<string | number | null | undefined>): number {
  return values.reduce<number>((cents, value) => cents + toCents(value), 0) / 100;
}

// 31b. Agrupa pelo ID da categoria: nomes podem se repetir entre categorias.
export function summarizeRevenueByCategory(dre: DreResult): RevenueByCategory[] {
  const byCategory = new Map<string, { categoryName: string; cents: number }>();
  for (const line of dre.lines) {
    if (line.group !== "GROSS_REVENUE") continue;
    const entry = byCategory.get(line.categoryId) ?? { categoryName: line.categoryName, cents: 0 };
    entry.cents += toCents(line.amount);
    byCategory.set(line.categoryId, entry);
  }
  return Array.from(byCategory, ([categoryId, { categoryName, cents }]) => ({
    categoryId,
    categoryName,
    amount: cents / 100,
  })).sort((a, b) => b.amount - a.amount);
}

export interface TitleWithPayments {
  amount: string;
  payments: Array<{ amount: string; reversed_at: string | null }> | null;
}

// Saldo em aberto de um conjunto de títulos: valor menos pagamentos não
// estornados. Um título nunca contribui com saldo negativo.
export function sumOpenBalance(titles: TitleWithPayments[]): number {
  let cents = 0;
  for (const title of titles) {
    const paid = (title.payments ?? [])
      .filter((payment) => !payment.reversed_at)
      .reduce((total, payment) => total + toCents(payment.amount), 0);
    cents += Math.max(toCents(title.amount) - paid, 0);
  }
  return cents / 100;
}

export interface RenewableContract {
  id: string;
  renewed_from_contract_id: string | null;
  status: string;
  billing_type: "ONE_TIME" | "RECURRING";
  monthly_value: string | null;
  starts_at: string | null;
}

// B22 (decisão do proprietário): o mês da virada é cobrado pelo contrato
// NOVO, cheio, sem pro rata. Retorna, por contrato renovado, a partir de
// quando ele foi substituído por uma renovação ACTIVE e cobrável
// ("" = desde sempre).
export function supersededContracts(contracts: RenewableContract[]): Map<string, string> {
  const result = new Map<string, string>();
  for (const renewal of contracts) {
    const previous = renewal.renewed_from_contract_id;
    if (!previous || renewal.status !== "ACTIVE" || renewal.billing_type !== "RECURRING" || !renewal.monthly_value) {
      continue;
    }
    const since = renewal.starts_at ?? "";
    const current = result.get(previous);
    if (current === undefined || since < current) result.set(previous, since);
  }
  return result;
}

export interface MrrContract {
  id: string;
  renewed_from_contract_id: string | null;
  client_id: string;
  billing_type: "ONE_TIME" | "RECURRING";
  status: string;
  monthly_value: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

// 32. MRR na data de referência: contratos RECURRING ACTIVE cuja vigência
// (início e fim inclusivos) contém `asOf`. Sem data de início = já vigente.
// `excludedClientIds` é o ponto único para a futura exclusão de contas
// internas (decisão D4) — hoje o schema não tem essa classificação.
export function computeMrr(
  contracts: MrrContract[],
  asOf: string,
  excludedClientIds: ReadonlySet<string> = new Set(),
): number {
  const superseded = supersededContracts(contracts);
  return sumMoney(
    contracts
      .filter(
        (contract) =>
          contract.status === "ACTIVE" &&
          contract.billing_type === "RECURRING" &&
          (contract.starts_at === null || contract.starts_at <= asOf) &&
          (contract.ends_at === null || contract.ends_at >= asOf) &&
          !(superseded.has(contract.id) && superseded.get(contract.id)! <= asOf) &&
          !excludedClientIds.has(contract.client_id),
      )
      .map((contract) => contract.monthly_value),
  );
}

export interface AccountBase {
  id: string;
  initial_balance: string;
  opening_balance?: string | null;
  opening_date?: string | null;
}
export type CashMovementKind = "RECEIPT" | "PAYMENT" | "TRANSFER_IN" | "TRANSFER_OUT";
export interface CashMovement {
  accountId: string;
  date: string;
  amount: string;
  sign: 1 | -1;
  kind?: CashMovementKind;
}

// 28. Saldo por conta em `asOf`. A partir da data de abertura vale o saldo de
// abertura e só o que foi liquidado desde então; antes dela, o saldo inicial
// histórico. Nada anterior à abertura é somado duas vezes.
export function accountBalances(accounts: AccountBase[], movements: CashMovement[], asOf: string): Map<string, number> {
  const result = new Map<string, number>();
  for (const account of accounts) {
    const useOpening = !!account.opening_date && asOf >= account.opening_date;
    let cents = toCents(useOpening ? account.opening_balance : account.initial_balance);
    for (const m of movements) {
      if (m.accountId !== account.id || m.date > asOf || (useOpening && m.date < account.opening_date!)) continue;
      cents += m.sign * toCents(m.amount);
    }
    result.set(account.id, cents / 100);
  }
  return result;
}

export interface AccountBreakdown {
  opening: number; // saldo de abertura (ou saldo inicial histórico, sem abertura)
  receipts: number;
  payments: number;
  transfersIn: number;
  transfersOut: number;
  balance: number;
}

// Mesma regra de accountBalances, separando os componentes (soma = saldo).
export function accountBreakdown(accounts: AccountBase[], movements: CashMovement[], asOf: string): Map<string, AccountBreakdown> {
  const result = new Map<string, AccountBreakdown>();
  for (const account of accounts) {
    const useOpening = !!account.opening_date && asOf >= account.opening_date;
    const cents = { receipts: 0, payments: 0, transfersIn: 0, transfersOut: 0 };
    for (const m of movements) {
      if (m.accountId !== account.id || m.date > asOf || (useOpening && m.date < account.opening_date!)) continue;
      const value = toCents(m.amount);
      if (m.kind === "RECEIPT") cents.receipts += value;
      else if (m.kind === "PAYMENT") cents.payments += value;
      else if (m.kind === "TRANSFER_IN") cents.transfersIn += value;
      else cents.transfersOut += value;
    }
    const opening = toCents(useOpening ? account.opening_balance : account.initial_balance);
    result.set(account.id, {
      opening: opening / 100,
      receipts: cents.receipts / 100,
      payments: cents.payments / 100,
      transfersIn: cents.transfersIn / 100,
      transfersOut: cents.transfersOut / 100,
      balance: (opening + cents.receipts - cents.payments + cents.transfersIn - cents.transfersOut) / 100,
    });
  }
  return result;
}

// Caixa projetado por mês: parte do saldo de hoje e soma só o que está em aberto.
export function projectedCash(months: Array<{ month: string; projectedIn: number; projectedOut: number }>, total: number, today: string): Array<number | null> {
  return months.reduce<Array<number | null>>((acc, m) => {
    if (m.month < today.slice(0, 7)) return [...acc, null];
    const previous = acc.findLast((v) => v !== null) ?? total;
    return [...acc, Math.round((previous + m.projectedIn - m.projectedOut) * 100) / 100];
  }, []);
}

export interface FlowTitle {
  direction: "IN" | "OUT";
  date: string; // agendamento ou vencimento
  open: number;
}
export interface FlowPayment {
  direction: "IN" | "OUT";
  date: string;
  amount: string;
}
export interface FlowMonth {
  month: string;
  realizedIn: number;
  realizedOut: number;
  projectedIn: number;
  projectedOut: number;
}

// Fluxo de caixa: realizado = liquidações; projetado = saldo em aberto com data
// a partir de hoje. Em aberto com data passada é devolvido à parte (atrasado).
export function cashFlow(months: string[], payments: FlowPayment[], titles: FlowTitle[], today: string) {
  const rows = new Map(months.map((month) => [month, { month, realizedIn: 0, realizedOut: 0, projectedIn: 0, projectedOut: 0 }]));
  const late = { in: 0, out: 0 };
  for (const p of payments) {
    const row = rows.get(p.date.slice(0, 7));
    if (row) row[p.direction === "IN" ? "realizedIn" : "realizedOut"] += toCents(p.amount);
  }
  for (const t of titles) {
    if (t.date < today) {
      late[t.direction === "IN" ? "in" : "out"] += toCents(t.open);
      continue;
    }
    const row = rows.get(t.date.slice(0, 7));
    if (row) row[t.direction === "IN" ? "projectedIn" : "projectedOut"] += toCents(t.open);
  }
  return {
    months: [...rows.values()].map((r): FlowMonth => ({
      month: r.month,
      realizedIn: r.realizedIn / 100,
      realizedOut: r.realizedOut / 100,
      projectedIn: r.projectedIn / 100,
      projectedOut: r.projectedOut / 100,
    })),
    late: { in: late.in / 100, out: late.out / 100 },
  };
}
