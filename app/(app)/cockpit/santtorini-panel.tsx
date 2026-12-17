import { Card } from "@/components/ui/card";
import { getSanttoriniView } from "@/lib/external-kpis/queries";

const LABEL: Record<string, string> = {
  gross_revenue: "Faturamento bruto", net_revenue: "Receita líquida", gross_margin: "Margem bruta", result: "Resultado", cash: "Caixa",
  orders: "Pedidos", avg_ticket: "Ticket médio", stock_units: "Estoque (un.)", stock_value: "Valor do estoque", sales_retail: "Vendas varejo",
  sales_wholesale: "Vendas atacado", sales_marketplace: "Vendas marketplaces", media_spend: "Investimento em mídia", roas: "ROAS",
};
const RELIABILITY: Record<string, string> = { OK: "", PARTIAL: "parcial", UNAVAILABLE: "indisponível" };
const ERROR_TEXT: Record<string, string> = {
  ERP_AUTH: "o ERP recusou o token", ERP_TIMEOUT: "o ERP não respondeu a tempo", ERP_UNREACHABLE: "ERP inacessível",
  ERP_RATE_LIMITED: "limite de requisições do ERP", ERP_INVALID_PAYLOAD: "resposta do ERP fora do contrato", ERP_HTTP_ERROR: "erro HTTP do ERP", DATABASE_ERROR: "falha ao gravar o snapshot",
};

function format(value: number | null, unit: string): string {
  if (value === null) return "—";
  if (unit === "BRL") return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (unit === "PERCENT") return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

// Santtorini é separada da Qarvon: nada é somado ao consolidado da agência.
export async function SanttoriniPanel() {
  const view = await getSanttoriniView();
  const configured = view.state !== null || view.snapshot !== null;
  return (
    <Card className="mt-6">
      <h2 className="text-sm font-semibold text-foreground">Santtorini (ERP)</h2>
      {view.status === "ERROR" && <p className="mt-2 text-sm text-foreground-secondary">Indicadores da Santtorini indisponíveis: falha ao consultar o banco (verifique a migration 20270103100000).</p>}
      {view.status === "NEVER" && <p className="mt-2 text-sm text-foreground-secondary">{configured ? "Nenhum snapshot válido recebido ainda." : "Integração não configurada (SANTTORINI_KPI_URL/TOKEN/ORGANIZATION_ID e o job santtorini-kpis)."}</p>}
      {view.snapshot && (
        <>
          <p className="mt-1 text-xs text-foreground-secondary">
            Período {view.snapshot.period_from} a {view.snapshot.period_to} · gerado em {new Date(view.snapshot.generated_at).toLocaleString("pt-BR")}
            {view.status === "STALE" && <b className="ml-2 text-amber-700">dados desatualizados</b>}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
            {view.snapshot.metrics.map((m) => (
              <div key={m.key} className="rounded-md border border-border p-2">
                <dt className="text-xs text-foreground-secondary">{LABEL[m.key] ?? m.key}</dt>
                <dd className="font-medium">{format(m.value, m.unit)}{RELIABILITY[m.reliability] && <span className="ml-1 text-xs text-foreground-muted">({RELIABILITY[m.reliability]})</span>}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {view.state?.last_error_code && <p className="mt-2 text-xs text-amber-700">Última coleta falhou: {ERROR_TEXT[view.state.last_error_code] ?? view.state.last_error_code}. Exibindo o último snapshot válido.</p>}
    </Card>
  );
}
