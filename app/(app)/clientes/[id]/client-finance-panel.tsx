import Link from "next/link";
import { Card } from "@/components/ui/card";
import { getClientFinance } from "@/lib/finance/client-finance";
import { relationshipMonths } from "@/lib/finance/ltv";
import { LtvForm } from "./ltv-form";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (v: string) => v.slice(0, 10).split("-").reverse().join("/");

function Item({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <p className="text-xs text-foreground-muted">{label}</p>
      <p className="font-medium text-foreground">{value}</p>
      {hint && <p className="text-xs text-foreground-muted">{hint}</p>}
    </div>
  );
}

export async function ClientFinancePanel({ clientId, relationshipStartedAt }: { clientId: string; relationshipStartedAt: string | null }) {
  const data = await getClientFinance(clientId, relationshipStartedAt);
  const { ltv } = data;
  const months = data.relationshipStart ? relationshipMonths(data.relationshipStart, data.today) : null;

  return (
    <div className="space-y-4 text-sm">
      <Card className="grid gap-4 sm:grid-cols-4">
        <Item label="Mensalidade atual" value={money(data.monthlyContract)} hint={data.monthlyOther > 0 ? `+ ${money(data.monthlyOther)} recorrente fora de contrato` : "contratual"} />
        <Item
          label="Tempo de relacionamento"
          value={months === null ? "Sem data de início" : `${months} ${months === 1 ? "mês" : "meses"}`}
          hint={data.relationshipStart ? `desde ${day(data.relationshipStart)}${data.relationshipFromContract ? " (primeiro contrato)" : ""}` : undefined}
        />
        <Item label="Receita por competência (total)" value={money(data.revenueTotal)} />
        <Item label="Recebido no sistema" value={money(data.received)} />
        <Item label="Despesas vinculadas" value={money(data.expenseTotal)} />
        <Item
          label="Margem de contribuição (parcial)"
          value={data.hasDirectCosts ? money(data.margin) : "Sem custos vinculados"}
          hint="Só despesas ligadas ao cliente; sem rateio de despesas gerais."
        />
        <Item label="Inadimplência" value={money(data.overdue)} />
      </Card>

      <Card className="grid gap-4 sm:grid-cols-4">
        <Item label="LTV histórico (informado)" value={money(ltv.historical)} hint={data.record ? `antes de ${day(ltv.cutoff)} · ${data.record.source}` : "não informado"} />
        <Item label="LTV realizado no sistema" value={money(ltv.system)} hint={`recebido a partir de ${day(ltv.cutoff)}`} />
        <Item label="LTV total realizado" value={money(ltv.total)} hint={ltv.beforeCutoff > 0 ? `${money(ltv.beforeCutoff)} recebidos antes do marco não somam (cobertos pelo histórico)` : undefined} />
        <Item label="Receita contratada futura" value={money(ltv.contracted)} hint={ltv.contractedUntil ? `até ${day(ltv.contractedUntil)}${ltv.openEnded ? " (há contrato sem término)" : ""}` : "sem contrato vigente"} />
        <Item label="LTV projetado (estimativa)" value={ltv.projected === null ? "Não calculado" : money(ltv.projected)} hint={ltv.projectedReason ?? "total realizado + contratado até o fim da vigência; sem renovação nem cancelamento"} />
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold text-foreground">Informar LTV histórico</h2>
        <LtvForm clientId={clientId} record={data.record} relationshipStartedAt={relationshipStartedAt} />
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold text-foreground">Receitas e despesas por competência</h2>
        {data.months.length === 0 ? (
          <p className="text-foreground-secondary">Nenhum lançamento.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full">
            <thead>
              <tr className="text-right text-xs text-foreground-muted">
                <th className="text-left">Mês</th>
                <th>Receitas</th>
                <th>Despesas</th>
              </tr>
            </thead>
            <tbody>
              {data.months.map((m) => (
                <tr key={m.month} className="border-t border-border-subtle text-right">
                  <td className="py-1 text-left">{m.month.split("-").reverse().join("/")}</td>
                  <td>{money(m.revenue)}</td>
                  <td>{money(m.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        )}
        <Link href={`/financeiro/lancamentos?clientId=${clientId}&from=&to=`} className="mt-3 inline-block text-accent hover:underline">
          Ver lançamentos →
        </Link>
      </Card>
    </div>
  );
}
