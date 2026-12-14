import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { Card } from "@/components/ui/card";
import { ProducaoSubnav } from "@/app/(app)/producao/producao-subnav";
import { listProductionTasks } from "@/lib/production/queries";
import { listOrganizationProfiles } from "@/lib/profiles/queries";
import { AppError } from "@/lib/errors";
import { RecordingAgendaClient } from "@/app/(app)/producao/gravacoes/recording-agenda-client";

// Agenda de gravações = capture_date dos mesmos production_tasks — uma
// visão separada do calendário editorial (que usa publish_date), para
// não misturar "quando grava" com "quando publica" (docs/DECISIONS.md).
export default async function AgendaGravacoesPage() {
  let errorMessage: string | null = null;
  let tasks: Awaited<ReturnType<typeof listProductionTasks>> = [];
  let profiles: Awaited<ReturnType<typeof listOrganizationProfiles>> = [];

  try {
    const { organization } = await getTenantContext();
    const today = dateInTimezone(organization.timezone);
    [tasks, profiles] = await Promise.all([
      listProductionTasks({ captureDateFrom: today }),
      listOrganizationProfiles(),
    ]);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage = "Não foi possível carregar a agenda de gravações agora. Tente novamente em instantes.";
  }

  const withCapture = tasks.filter((task) => task.captureDate !== null);

  return (
    <div className="space-y-6">
      <ProducaoSubnav active="gravacoes" />
      <div>
        <h1 className="text-xl font-semibold text-foreground">Agenda de gravações</h1>
        <p className="text-sm text-foreground-secondary">
          Próximas captações agendadas, agrupadas por dia.
        </p>
      </div>

      {errorMessage ? (
        <Card>
          <p className="text-sm text-danger">{errorMessage}</p>
        </Card>
      ) : (
        <RecordingAgendaClient tasks={withCapture} profiles={profiles} />
      )}
    </div>
  );
}
