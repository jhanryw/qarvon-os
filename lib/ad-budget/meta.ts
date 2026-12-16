// Campos financeiros da conta na Marketing API (somente leitura).
// A documentação oficial NÃO expõe o saldo pré-pago disponível: `balance` é valor a pagar.
export interface RawAccountFunding { amount_spent?: string; spend_cap?: string; balance?: string; currency?: string; account_status?: number; is_prepay_account?: boolean }

export function normalizeFunding(raw: RawAccountFunding, fallbackCurrency: string) {
  // valores vêm na menor unidade da moeda (centavos em BRL)
  const digits = new Intl.NumberFormat("en", { style: "currency", currency: raw.currency ?? fallbackCurrency }).resolvedOptions().maximumFractionDigits ?? 2;
  const value = (v: string | undefined) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v) / 10 ** digits);
  return {
    is_prepay: raw.is_prepay_account ?? null,
    spend_cap: value(raw.spend_cap) || null, // 0 = sem limite
    amount_spent: value(raw.amount_spent),
    amount_due: value(raw.balance),
    account_status: raw.account_status ?? null,
  };
}
