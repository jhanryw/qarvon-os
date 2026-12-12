import Link from "next/link";
import { Card } from "@/components/ui/card";
import { AppError } from "@/lib/errors";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { getClientById, type Client } from "@/lib/clients/queries";
import { listProductionStages, type ProductionStage } from "@/lib/production/queries";
import { listScriptItems } from "@/lib/production/scripts-queries";
import { isIsoDate, monthRange, type ScriptItem } from "@/lib/production/scripts";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { ProducaoSubnav } from "@/app/(app)/producao/producao-subnav";
import { ClientProductionTabs } from "@/app/(app)/producao/[clientId]/client-tabs";
import { ScriptsClient } from "@/app/(app)/producao/[clientId]/roteiros/scripts-client";

export default async function RoteirosPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { clientId } = await params;
  const query = await searchParams;

  let client: Client | null = null;
  let stages: ProductionStage[] = [];
  let items: ScriptItem[] = [];
  let from = "";
  let to = "";
  let errorMessage: string | null = null;

  try {
    const { organization } = await getTenantContext();
    const today = dateInTimezone(organization.timezone);
    const defaults = monthRange(today, 0);
    from = isIsoDate(query.de) ? query.de : defaults.from;
    to = isIsoDate(query.ate) ? query.ate : defaults.to;
    if (from > to) [from, to] = [to, from];
    client = await getClientById(clientId);
    [stages, items] = await Promise.all([
      listProductionStages({ includeInactive: true }),
      listScriptItems(clientId, { from, to }),
    ]);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage =
      error.code === "NOT_FOUND" ? "Cliente não encontrado." : "Não foi possível carregar os roteiros agora.";
  }

  if (!client || errorMessage) {
    return (
      <Card>
        <p className="text-sm text-danger">{errorMessage ?? "Não foi possível carregar os roteiros agora."}</p>
      </Card>
    );
  }

  const { organization } = await getTenantContext();
  const today = dateInTimezone(organization.timezone);

  return (
    <div className="space-y-6">
      <ProducaoSubnav active="clientes" />
      <div>
        <Link href="/producao" className="text-xs text-accent">
          ← Produção
        </Link>
        <h1 className="mt-1 text-xl font-semibold text-foreground">{client.trade_name}</h1>
      </div>
      <ClientProductionTabs clientId={clientId} active="roteiros" />
      <ScriptsClient
        clientId={clientId}
        today={today}
        from={from}
        to={to}
        items={items}
        stages={stages.map((s) => ({ id: s.id, name: s.name, position: s.position }))}
      />
    </div>
  );
}
