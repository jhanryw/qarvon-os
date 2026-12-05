import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { IntegrationStatusCard } from "@/app/(app)/configuracoes/integracoes/integration-status-card";
import { listIntegrationStatuses } from "@/lib/integrations-status/queries";

export default async function IntegrationsStatusPage() {
  const statuses = await listIntegrationStatuses();

  return (
    <div>
      <SettingsSubnav active="integracoes" />
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Integrações</h1>
        <p className="text-sm text-neutral-500">
          Estado de cada integração, com dados reais de configuração e execução — nunca um status inventado.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {statuses.map((status) => (
          <IntegrationStatusCard key={status.key} status={status} />
        ))}
      </div>
    </div>
  );
}
