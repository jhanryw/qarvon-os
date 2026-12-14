import { getTenantContext } from "@/lib/auth/tenant-context";
import { listTransfers } from "@/lib/finance/entries";
import { getCashFlow } from "@/lib/finance/projection-queries";
import { ForecastPanel } from "./forecast-panel";
import { getAccountBalances } from "@/lib/finance/metrics";
import { listFinancialAccounts } from "@/lib/finance/queries";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { TransferPanel } from "./transfer-panel";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default async function CashFlowPage() {
  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const [flow, accounts, balances, transfers] = await Promise.all([
    getCashFlow(),
    listFinancialAccounts(),
    getAccountBalances(today),
    listTransfers(),
  ]);
  const total = [...balances.values()].reduce((sum, v) => sum + Math.round(v * 100), 0) / 100;
  // saldo projetado parte do caixa de hoje e soma só o que ainda está em aberto
  const projected = flow.months.reduce<Array<number | null>>((acc, m) => {
    if (m.month < today.slice(0, 7)) return [...acc, null];
    const previous = acc.findLast((v) => v !== null) ?? total;
    return [...acc, Math.round((previous + m.projectedIn - m.projectedOut) * 100) / 100];
  }, []);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-xl font-semibold text-foreground">Fluxo de caixa</h1>

      <div className="mb-6 grid gap-2 sm:grid-cols-3">
        {accounts.map((a) => (
          <div key={a.id} className="rounded-md border border-border p-3">
            <p className="text-xs text-foreground-muted">{a.name}{!a.active && " (inativa)"}</p>
            <p className="text-base font-semibold text-foreground">{money(balances.get(a.id) ?? 0)}</p>
          </div>
        ))}
        <div className="rounded-md border border-border bg-background-subtle p-3">
          <p className="text-xs text-foreground-muted">Saldo total hoje</p>
          <p className="text-base font-semibold text-foreground">{money(total)}</p>
        </div>
      </div>

      <ForecastPanel events={flow.events} balance={flow.balance} today={today} />

      <h2 className="mb-2 text-sm font-semibold text-foreground">Por mês</h2>
      <div className="mb-3 overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border text-right text-xs text-foreground-muted">
              <th className="px-3 py-2 text-left">Mês</th>
              <th className="px-3 py-2">Entradas realizadas</th>
              <th className="px-3 py-2">Saídas realizadas</th>
              <th className="px-3 py-2">Previsto a receber</th>
              <th className="px-3 py-2">Previsto a pagar</th>
              <th className="px-3 py-2">Saldo projetado</th>
            </tr>
          </thead>
          <tbody>
            {flow.months.map((m, index) => {
              const balance = projected[index];
              return (
                <tr key={m.month} className="border-b border-border-subtle text-right">
                  <td className="px-3 py-2 text-left">{m.month.split("-").reverse().join("/")}</td>
                  <td className="px-3 py-2">{money(m.realizedIn)}</td>
                  <td className="px-3 py-2">{money(m.realizedOut)}</td>
                  <td className="px-3 py-2 text-foreground-muted">{money(m.projectedIn)}</td>
                  <td className="px-3 py-2 text-foreground-muted">{money(m.projectedOut)}</td>
                  <td className="px-3 py-2 font-medium">{balance === null ? "—" : money(balance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mb-6 text-xs text-foreground-muted">
        Previsto = saldo em aberto mais mensalidades e recorrências ainda não geradas, pela data esperada. Vencidos a
        receber ({money(flow.late.in)}) ficam fora; vencidos a pagar ({money(flow.late.out)}) continuam devidos e entram
        nos horizontes acima, não nesta tabela.
      </p>

      <TransferPanel accounts={accounts} transfers={transfers} today={today} />
    </div>
  );
}
