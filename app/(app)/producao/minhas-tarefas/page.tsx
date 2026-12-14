import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { Card } from "@/components/ui/card";
import { ProducaoSubnav } from "@/app/(app)/producao/producao-subnav";
import {
  listProductionTasks,
  listProductionStages,
  computeProductionTaskIndicators,
} from "@/lib/production/queries";
import { listOrganizationProfiles } from "@/lib/profiles/queries";
import { listClients } from "@/lib/clients/queries";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { ProductionTaskListClient } from "@/app/(app)/producao/todas/production-task-list-client";
import type { ProductionTaskPriority } from "@/app/(app)/producao/todas/filters";

export default async function MinhasTarefasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;

  let errorMessage: string | null = null;
  let tasks: Awaited<ReturnType<typeof listProductionTasks>> = [];
  let stages: Awaited<ReturnType<typeof listProductionStages>> = [];
  let profiles: Awaited<ReturnType<typeof listOrganizationProfiles>> = [];
  let clients: Awaited<ReturnType<typeof listClients>>["clients"] = [];

  try {
    const { profile } = await getTenantContext();
    [tasks, stages, profiles, { clients }] = await Promise.all([
      listProductionTasks({
        clientId: params.cliente || undefined,
        priority: (params.prioridade as ProductionTaskPriority | undefined) || undefined,
        stageId: params.etapa || undefined,
        dueBefore: params.prazo || undefined,
        responsibleProfileId: profile.id,
      }),
      listProductionStages(),
      listOrganizationProfiles(),
      listClients({ pageSize: 100 }),
    ]);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage = "Não foi possível carregar suas tarefas agora. Tente novamente em instantes.";
  }

  const { organization } = await getTenantContext();
  const indicators = computeProductionTaskIndicators(tasks, dateInTimezone(organization.timezone));

  return (
    <div className="space-y-6">
      <ProducaoSubnav active="minhas" />
      <div>
        <h1 className="text-xl font-semibold text-foreground">Minhas tarefas</h1>
        <p className="text-sm text-foreground-secondary">
          Tarefas de produção atribuídas a você, em todos os clientes.
        </p>
      </div>

      {errorMessage ? (
        <Card>
          <p className="text-sm text-danger">{errorMessage}</p>
        </Card>
      ) : (
        <ProductionTaskListClient
          tasks={tasks}
          indicators={indicators}
          stages={stages}
          profiles={profiles}
          clients={clients}
          showResponsibleFilter={false}
          basePath="/producao/minhas-tarefas"
        />
      )}
    </div>
  );
}
