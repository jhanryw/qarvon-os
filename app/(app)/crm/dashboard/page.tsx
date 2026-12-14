import { can } from "@/lib/auth/permissions";
import { getMrr } from "@/lib/finance/metrics";
import { firstDayOfMonth } from "@/lib/utils/periods";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { Card } from "@/components/ui/card";
import { CrmSubnav } from "@/app/(app)/crm/crm-subnav";
import { PeriodFilterForm } from "@/app/(app)/crm/dashboard/period-filter-form";
import { getCrmDashboardData } from "@/lib/crm-dashboard/queries";
import { AppError } from "@/lib/errors";
import { formatBRCurrency, formatBRNumber } from "@/lib/meta-marketing/reports";

function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${(value * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

export default async function CrmDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { organization, profile } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);
  const from = params.from || firstDayOfMonth(today);
  const to = params.to || today;
  // MRR tem uma única definição (contratos); visível só a quem vê o financeiro.
  const mrr = can(profile.role, "finance") ? await getMrr() : null;

  let data: Awaited<ReturnType<typeof getCrmDashboardData>> | null = null;
  let errorMessage: string | null = null;
  try {
    data = await getCrmDashboardData({ from, to });
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage = "Não foi possível carregar o dashboard agora. Tente novamente em instantes.";
  }

  return (
    <div>
      <CrmSubnav active="dashboard" />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Dashboard comercial</h1>
          <p className="text-sm text-neutral-500">
            Indicadores reais do funil — definições em docs/METRICS.md.
          </p>
        </div>
        <PeriodFilterForm from={from} to={to} />
      </div>

      {errorMessage && (
        <Card>
          <p className="text-sm text-red-600">{errorMessage}</p>
        </Card>
      )}

      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Leads recebidos" value={formatBRNumber(data.leadsReceived)} />
            <StatCard label="Propostas" value={formatBRNumber(data.proposalsCount)} />
            <StatCard label="Fechamentos" value={formatBRNumber(data.dealsCount)} />
            <StatCard label="Perdidos" value={formatBRNumber(data.lostCount)} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Novo MRR (fechamentos do período)" value={formatBRCurrency(data.newMrr, "BRL")} />
            <StatCard
              label="Ticket médio"
              value={data.averageTicket === null ? "—" : formatBRCurrency(data.averageTicket, "BRL")}
              caption="(TCV + MRR somados dos fechamentos) / quantidade de fechamentos"
            />
            <StatCard
              label="Conversão (coorte)"
              value={formatPercent(data.cohortConversionRate)}
              caption="Dos leads criados no período, quantos já fecharam (a qualquer momento)"
            />
            {mrr !== null && (
              <StatCard
                label="MRR (contratos vigentes)"
                value={formatBRCurrency(mrr, "BRL")}
                caption="Mesma definição do Financeiro — não filtrado por período"
              />
            )}
          </div>

          <Card>
            <h2 className="mb-4 text-sm font-semibold text-neutral-900">Origem dos leads no período</h2>
            {data.leadsBySource.length === 0 ? (
              <p className="text-sm text-neutral-400">Nenhum lead criado no período selecionado.</p>
            ) : (
              <ul className="space-y-2">
                {data.leadsBySource.map((source) => (
                  <li
                    key={source.sourceId ?? "none"}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-neutral-600">{source.sourceName}</span>
                    <span className="font-medium text-neutral-900">{formatBRNumber(source.count)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <p className="text-xs text-neutral-400">
            &quot;Leads qualificados&quot; (docs/METRICS.md §3) não é calculável corretamente hoje:
            exigiria um flag formal em pipeline_stages identificando a etapa qualificada, e decidir
            isso pelo nome da etapa quebraria a garantia do schema contra renomeação. Fica de fora até
            esse flag existir, em vez de uma aproximação silenciosa.
          </p>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, caption }: { label: string; value: string; caption?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-2xl font-semibold text-neutral-900">{value}</p>
      {caption && <p className="mt-1 text-[11px] text-neutral-400">{caption}</p>}
    </Card>
  );
}
