import { getTenantContext } from "@/lib/auth/tenant-context";
import { projectedCash } from "@/lib/finance/calculations";
import { getAccountBreakdown } from "@/lib/finance/metrics";
import { getCashFlow } from "@/lib/finance/projection-queries";
import { listFinancialAccounts } from "@/lib/finance/queries";
import { listReconciliations } from "@/lib/finance/reconciliation";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { ReconcileForm } from "./reconcile-form";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (v: string) => v.split("-").reverse().join("/");
const TYPE: Record<string, string> = { BANK: "Conta bancária", CASH: "Caixa físico", DIGITAL_WALLET: "Conta digital", RESERVE: "Reserva financeira" };

export default async function CashPage() {
  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const [accounts, breakdown, flow, history] = await Promise.all([listFinancialAccounts(), getAccountBreakdown(today), getCashFlow(), listReconciliations()]);
  const rows = accounts.map((a) => ({ account: a, b: breakdown.get(a.id) }));
  const sum = (pick: (b: NonNullable<(typeof rows)[number]["b"]>) => number) =>
    Math.round(rows.reduce((t, r) => t + (r.b ? Math.round(pick(r.b) * 100) : 0), 0)) / 100;
  const total = sum((b) => b.balance);
  const projected = projectedCash(flow.months, total, today).findLast((v) => v !== null) ?? total;
  const missingOpening = accounts.filter((a) => a.active && !a.opening_date);
  const name = (id: string) => accounts.find((a) => a.id === id)?.name ?? "Conta";

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-2 text-xl font-semibold text-foreground">Caixa e conferência</h1>
      <div className="mb-4 rounded-md border border-border bg-background-subtle p-3 text-sm text-foreground-muted">
        <p className="font-medium text-foreground">Como iniciar o controle em 01/01/2027</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5">
          <li>Em <em>Contas e categorias</em>, cadastre cada caixa físico, conta bancária, conta digital e reserva.</li>
          <li>Informe o saldo real de cada conta em 01/01/2027 como <strong>saldo de abertura</strong> (data de referência 01/01/2027).</li>
          <li>Daqui em diante só entram recebimentos, pagamentos e transferências. Saldo de abertura, aporte e transferência <strong>não são faturamento</strong>.</li>
          <li>Confira periodicamente o saldo real abaixo. A divergência é só registrada: corrija a causa pelos lançamentos.</li>
        </ol>
      </div>
      {missingOpening.length > 0 && (
        <p role="alert" className="mb-3 rounded-md bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
          Sem saldo de abertura: {missingOpening.map((a) => a.name).join(", ")}. Defina em Contas e categorias.
        </p>
      )}

      <div className="mb-4 overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-border text-right text-xs text-foreground-muted">
              <th className="px-3 py-2 text-left">Conta</th><th className="px-3 py-2">Abertura</th><th className="px-3 py-2">Recebimentos</th>
              <th className="px-3 py-2">Pagamentos</th><th className="px-3 py-2">Transf. entrada</th><th className="px-3 py-2">Transf. saída</th>
              <th className="px-3 py-2">Saldo atual</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ account: a, b }) => (
              <tr key={a.id} className="border-b border-border-subtle text-right">
                <td className="px-3 py-2 text-left">{a.name}<p className="text-xs text-foreground-muted">{TYPE[a.type] ?? a.type}{!a.active && " · inativa"}{a.opening_date ? ` · abertura ${day(a.opening_date)}` : " · sem abertura"}</p></td>
                <td className="px-3 py-2">{b ? money(b.opening) : "—"}</td><td className="px-3 py-2">{b ? money(b.receipts) : "—"}</td>
                <td className="px-3 py-2">{b ? money(b.payments) : "—"}</td><td className="px-3 py-2">{b ? money(b.transfersIn) : "—"}</td>
                <td className="px-3 py-2">{b ? money(b.transfersOut) : "—"}</td><td className="px-3 py-2 font-medium">{b ? money(b.balance) : "—"}</td>
              </tr>
            ))}
            <tr className="text-right font-medium">
              <td className="px-3 py-2 text-left">Saldo total</td>
              <td className="px-3 py-2">{money(sum((b) => b.opening))}</td><td className="px-3 py-2">{money(sum((b) => b.receipts))}</td>
              <td className="px-3 py-2">{money(sum((b) => b.payments))}</td><td className="px-3 py-2">{money(sum((b) => b.transfersIn))}</td>
              <td className="px-3 py-2">{money(sum((b) => b.transfersOut))}</td><td className="px-3 py-2">{money(total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mb-6 text-sm text-foreground">Caixa projetado ao fim do horizonte do fluxo: <strong>{money(projected)}</strong>
        <span className="text-xs text-foreground-muted"> (saldo de hoje + a receber − a pagar em aberto; ver Fluxo de caixa)</span></p>

      <h2 className="mb-2 text-sm font-semibold text-foreground">Conferir saldo real</h2>
      <ReconcileForm accounts={accounts.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name }))} />
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-border text-right text-xs text-foreground-muted">
            <th className="px-3 py-2 text-left">Data</th><th className="px-3 py-2 text-left">Conta</th><th className="px-3 py-2">Sistema</th>
            <th className="px-3 py-2">Informado</th><th className="px-3 py-2">Diferença</th></tr></thead>
          <tbody>
            {history.map((r) => (
              <tr key={r.id} className="border-b border-border-subtle text-right">
                <td className="px-3 py-2 text-left">{day(r.asOf)}</td><td className="px-3 py-2 text-left">{name(r.accountId)}{r.note && <p className="text-xs text-foreground-muted">{r.note}</p>}</td>
                <td className="px-3 py-2">{money(r.systemBalance)}</td><td className="px-3 py-2">{money(r.informedBalance)}</td>
                <td className={`px-3 py-2 font-medium ${r.difference === 0 ? "text-green-700" : "text-red-700"}`}>{r.difference === 0 ? "confere" : money(r.difference)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {history.length === 0 && <p className="px-3 py-6 text-center text-sm text-foreground-muted">Nenhuma conferência registrada.</p>}
      </div>
    </div>
  );
}
