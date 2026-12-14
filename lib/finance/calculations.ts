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
