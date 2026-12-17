import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { getDiagnosticsSnapshot } from "@/lib/diagnostics/queries";
import { listIntegrationStatuses } from "@/lib/integrations-status/queries";
import { redirect } from "next/navigation";

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString("pt-BR") : "—";
}

export default async function DiagnosticsPage() {
  const { profile } = await getTenantContext();
  if (profile.role !== "ADMIN") {
    redirect("/configuracoes/organizacao");
  }

  const [snapshot, integrations] = await Promise.all([getDiagnosticsSnapshot(), listIntegrationStatuses()]);

  return (
    <div>
      <SettingsSubnav active="diagnostico" />
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Diagnóstico</h1>
        <p className="text-sm text-neutral-500">
          Visão administrativa simples do estado da aplicação — sem credenciais, sem infraestrutura de logs nova.
        </p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs text-foreground-muted">Versão da aplicação</p>
          <p className="text-lg font-semibold text-foreground">{snapshot.appVersion}</p>
        </Card>
        <Card>
          <p className="text-xs text-foreground-muted">Conexão com o banco</p>
          <p className={`text-lg font-semibold ${snapshot.databaseReachable ? "text-success" : "text-danger"}`}>
            {snapshot.databaseReachable ? "OK" : "Falha"}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-foreground-muted">Integrações com falha recente</p>
          <p className="text-lg font-semibold text-foreground">
            {integrations.filter((i) => i.level === "error").length} de {integrations.length}
          </p>
        </Card>
      </div>

      <Card className="mb-6">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Estado das integrações</h2>
        <ul className="space-y-1 text-sm">
          {integrations.map((i) => (
            <li key={i.key} className="flex items-center justify-between">
              <span className="text-foreground-secondary">{i.name}</span>
              <span
                className={
                  i.level === "ok"
                    ? "text-success"
                    : i.level === "error"
                      ? "text-danger"
                      : "text-foreground-muted"
                }
              >
                {i.level === "ok"
                  ? "OK"
                  : i.level === "error"
                    ? "Falha"
                    : i.level === "not_configured"
                      ? "Não configurada"
                      : i.level === "configured_inactive"
                        ? "Inativa"
                        : "Sem execução"}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="mb-1 text-sm font-semibold text-foreground">Últimas sincronizações (Meta Marketing)</h2>
        <p className="mb-3 text-xs text-foreground-muted">
          Identificadores de correlação de falhas detalhadas ficam no log do servidor (EasyPanel), não duplicados aqui.
        </p>
        {snapshot.recentSyncs.length === 0 ? (
          <p className="text-sm text-foreground-muted">Nenhuma sincronização registrada ainda.</p>
        ) : (
          <div className="overflow-x-auto">
<table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-foreground-muted">
                <th className="px-2 py-1">Conta</th>
                <th className="px-2 py-1">Status</th>
                <th className="px-2 py-1">Início</th>
                <th className="px-2 py-1">Fim</th>
                <th className="px-2 py-1">Erro</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.recentSyncs.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-0">
                  <td className="px-2 py-1">{row.adAccountName}</td>
                  <td className="px-2 py-1">{row.status}</td>
                  <td className="px-2 py-1">{formatDate(row.startedAt)}</td>
                  <td className="px-2 py-1">{formatDate(row.finishedAt)}</td>
                  <td className="px-2 py-1 text-danger">{row.error ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        )}
      </Card>
    </div>
  );
}
