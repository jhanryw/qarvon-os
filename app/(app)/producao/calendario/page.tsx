import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { Card } from "@/components/ui/card";
import { ProducaoSubnav } from "@/app/(app)/producao/producao-subnav";
import { listProductionTasks } from "@/lib/production/queries";
import { listOrganizationProfiles } from "@/lib/profiles/queries";
import { AppError } from "@/lib/errors";
import { parseYearMonth, monthRangeForGrid } from "@/lib/production/calendar-helpers";
import { EditorialCalendarClient } from "@/app/(app)/producao/calendario/editorial-calendar-client";

// Calendário editorial = publish_date dos mesmos production_tasks do
// Kanban (nenhuma estrutura paralela). capture_date tem sua própria
// visão em /producao/gravacoes, para não confundir "quando grava" com
// "quando publica" no mesmo grid (docs/DECISIONS.md).
export default async function CalendarioEditorialPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { organization } = await getTenantContext();
  const { year, month } = parseYearMonth(params.mes, dateInTimezone(organization.timezone));
  const { from, to } = monthRangeForGrid(year, month);

  let errorMessage: string | null = null;
  let tasks: Awaited<ReturnType<typeof listProductionTasks>> = [];
  let profiles: Awaited<ReturnType<typeof listOrganizationProfiles>> = [];

  try {
    const [published, captured, orgProfiles] = await Promise.all([
      listProductionTasks({ publishDateFrom: from, publishDateTo: to }),
      listProductionTasks({ captureDateFrom: from, captureDateTo: to }),
      listOrganizationProfiles(),
    ]);
    // união sem duplicar: a mesma tarefa pode ter publicação e gravação no mês
    const byId = new Map([...published, ...captured].map((t) => [t.id, t]));
    tasks = [...byId.values()];
    profiles = orgProfiles;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorMessage = "Não foi possível carregar o calendário agora. Tente novamente em instantes.";
  }

  return (
    <div className="space-y-6">
      <ProducaoSubnav active="calendario" />
      <div>
        <h1 className="text-xl font-semibold text-foreground">Calendário editorial</h1>
        <p className="text-sm text-foreground-secondary">
          Datas de publicação das tarefas de produção. Arraste um card para
          outro dia para reagendar.
        </p>
      </div>

      {errorMessage ? (
        <Card>
          <p className="text-sm text-danger">{errorMessage}</p>
        </Card>
      ) : (
        <EditorialCalendarClient year={year} month={month} tasks={tasks} profiles={profiles} />
      )}
    </div>
  );
}
