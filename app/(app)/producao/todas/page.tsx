import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { Card } from "@/components/ui/card";
import { ProducaoSubnav } from "@/app/(app)/producao/producao-subnav";
import {
  listProductionTasks,
  listProductionStages,
  computeProductionTaskIndicators,
} from "@/lib/production/queries";
import { listOrganizationProfiles } from "@/lib/profiles/queries";
import { listClients } from "@/lib/clients/queries";
import { AppError } from "@/lib/errors";
import { ProductionTaskListClient } from "@/app/(app)/producao/todas/production-task-list-client";
import type { ProductionTaskPriority } from "@/app/(app)/producao/todas/filters";

export default async function ProducaoTodasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const filters = {
    clientId: params.cliente || undefined,
    responsibleProfileId: params.responsavel || undefined,
    priority: (params.prioridade as ProductionTaskPriority | undefined) || undefined,
    stageId: params.etapa || undefined,
    dueBefore: params.prazo || undefined,
    includeArchived: params.arquivadas === "1",
  };

  let errorMessage: string | null = null;
  let tasks: Awaited<ReturnType<typeof listProductionTasks>> = [];
  let stages: Awaited<ReturnType<typeof listProductionStages>> = [];
  let profiles: Awaited<ReturnType<typeof listOrganizationProfiles>> = [];
  let clients: Awaited<ReturnType<typeof listClients>>["clients"] = [];

  try {
    [tasks, stages, profiles, { clients }] = await Promise.all([
      listProductionTasks(filters),
      listProductionStages(),
      listOrganizationProfiles(),
      listClients({ pageSize: 100 }),
    ]);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage = "Não foi possível carregar as tarefas agora. Tente novamente em instantes.";
  }

  const { organization } = await getTenantContext();
  const indicators = computeProductionTaskIndicators(tasks, dateInTimezone(organization.timezone));

  return (
    <div className="space-y-6">
      <ProducaoSubnav active="todas" />
      <div>
        <h1 className="text-xl font-semibold text-foreground">Todas as tarefas</h1>
        <p className="text-sm text-foreground-secondary">
          Visão consolidada de tarefas de produção de todos os clientes.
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
          showResponsibleFilter
          basePath="/producao/todas"
        />
      )}
    </div>
  );
}
