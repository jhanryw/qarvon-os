import { Card } from "@/components/ui/card";
import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { getMetaMarketingIntegrationSettings } from "@/lib/meta-marketing/integration";
import { listAdAccounts } from "@/lib/meta-marketing/queries";
import { listClients } from "@/lib/clients/queries";
import { AppError } from "@/lib/errors";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { listSyncStatuses, type AccountSyncStatus } from "@/lib/meta-marketing/sync-status-queries";
import { MetaMarketingSettingsForm } from "@/app/(app)/configuracoes/integracoes/meta-marketing/meta-marketing-settings-form";
import { AdAccountsPanel } from "@/app/(app)/configuracoes/integracoes/meta-marketing/ad-accounts-panel";
import type { MetaMarketingIntegrationSettings } from "@/lib/meta-marketing/integration";
import type { AdAccount } from "@/lib/meta-marketing/types";
import type { Client } from "@/lib/clients/queries";

export default async function MetaMarketingIntegrationPage() {
  let loaded: { settings: MetaMarketingIntegrationSettings; adAccounts: AdAccount[]; clients: Client[]; statuses: Record<string, AccountSyncStatus>; timeZone: string } | null = null;
  let errorMessage: string | null = null;

  try {
    const [settings, adAccounts, clientsResult, statuses, { organization }] = await Promise.all([
      getMetaMarketingIntegrationSettings(),
      listAdAccounts(),
      listClients({ pageSize: 100 }),
      listSyncStatuses(),
      getTenantContext(),
    ]);
    loaded = { settings, adAccounts, clients: clientsResult.clients, statuses, timeZone: organization.timezone };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage =
      error.code === "NO_ACCESS"
        ? "Só administradores podem configurar integrações."
        : "Não foi possível carregar a configuração da Meta Marketing API agora.";
  }

  return (
    <div>
      <SettingsSubnav active="meta-marketing" />
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Integrações — Meta Marketing API</h1>
        <p className="text-sm text-foreground-secondary">
          Espelho só leitura de campanhas, conjuntos, anúncios e métricas —
          gestão de campanhas continua no Meta Ads Manager. Não altera a
          Conversions API (configurada em outra aba).
        </p>
      </div>

      {errorMessage ? (
        <Card>
          <p className="text-sm text-danger">{errorMessage}</p>
        </Card>
      ) : loaded ? (
        <div className="space-y-6">
          <Card>
            <MetaMarketingSettingsForm initialSettings={loaded.settings} />
          </Card>
          <Card>
            <AdAccountsPanel
              adAccounts={loaded.adAccounts}
              clients={loaded.clients.map((client) => ({ id: client.id, tradeName: client.trade_name }))}
              integrationActive={loaded.settings.active && loaded.settings.hasAccessToken}
              initialStatuses={loaded.statuses}
              timeZone={loaded.timeZone}
            />
          </Card>
        </div>
      ) : null}
    </div>
  );
}
