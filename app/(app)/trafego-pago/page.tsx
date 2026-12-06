import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { listClients } from "@/lib/clients/queries";
import { dateInTimezone, addDays } from "@/lib/meta-marketing/dates";
import { getAggregatedMetricsForEntities, listAdAccounts, listBudgetPeriods } from "@/lib/meta-marketing/queries";
import { AppError } from "@/lib/errors";
import { TrafegoPagoDashboardView } from "@/app/(app)/trafego-pago/dashboard-view";
import type { AdAccount, AggregatedMetrics, BudgetPeriod } from "@/lib/meta-marketing/types";

// Dashboard consolidado (docs/specs/03-meta-marketing.md §6, revisado na
// auditoria de UX — docs/UX_AUDIT.md §2): antes, esta página era só uma
// tabela técnica de contas sem indicadores nem link — exigia ir em
// Clientes → abrir o cliente para só então ver qualquer resultado. Agora
// mostra o investimento/resultados do período corrente por conta
// diretamente aqui, e cada linha já é o link para o dashboard individual
// (critério de aceitação: alcançar resultados de uma conta em até 2
// cliques a partir da sidebar).
export default async function TrafegoPagoPage() {
  let adAccounts: AdAccount[] | null = null;
  let budgetPeriods: BudgetPeriod[] | null = null;
  let accountMetrics: Map<string, AggregatedMetrics> | null = null;
  let clientNameByAccountId: Map<string, string> | null = null;

  try {
    const { organization } = await getTenantContext();
    const today = dateInTimezone(organization.timezone);
    const since = addDays(today, -27);

    const [accounts, periods, { clients }] = await Promise.all([
      listAdAccounts(),
      listBudgetPeriods({ status: "ACTIVE" }),
      listClients({ pageSize: 100 }),
    ]);
    adAccounts = accounts;
    budgetPeriods = periods;

    const clientNameById = new Map(clients.map((client) => [client.id, client.trade_name]));
    // Contas ainda sem cliente vinculado (client_id nulo) não entram na
    // tabela principal nem na consulta de métricas — exibidas à parte,
    // de forma discreta (docs/UX_AUDIT.md / briefing §9.4), sem forçar
    // navegação a Configurações para notar que existem.
    const linkedAccounts = accounts.filter(
      (account): account is AdAccount & { client_id: string } => account.client_id !== null,
    );
    clientNameByAccountId = new Map(
      linkedAccounts.map((account) => [account.id, clientNameById.get(account.client_id) ?? "Cliente"]),
    );

    // Uma única chamada em lote (já protegida contra o truncamento do
    // hotfix P0) em vez de N consultas — mesmo padrão do dashboard por
    // cliente.
    accountMetrics = await getAggregatedMetricsForEntities(
      "AD_ACCOUNT",
      linkedAccounts.map((account) => account.id),
      { since, until: today },
    );
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Tráfego pago</h1>
        <p className="text-sm text-foreground-secondary">
          Espelho só leitura da Meta Marketing API — gestão de campanhas
          continua no Meta Ads Manager.
        </p>
      </div>

      {adAccounts === null || budgetPeriods === null || accountMetrics === null || clientNameByAccountId === null ? (
        <Card>
          <p className="text-sm text-danger">
            Não foi possível carregar os dados de tráfego pago agora. Tente
            novamente em instantes.
          </p>
        </Card>
      ) : (
        <TrafegoPagoDashboardView
          linkedAccounts={adAccounts.filter((account) => account.client_id !== null)}
          unlinkedAccounts={adAccounts.filter((account) => account.client_id === null)}
          budgetPeriods={budgetPeriods}
          accountMetrics={accountMetrics}
          clientNameByAccountId={clientNameByAccountId}
        />
      )}
    </div>
  );
}
