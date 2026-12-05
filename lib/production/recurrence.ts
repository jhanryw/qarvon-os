import { createAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import type { ProductionTask } from "@/lib/production/queries";
import type { TablesInsert } from "@/types/database";

// Geração automática de tarefas recorrentes de produção
// (docs/specs/04-production.md: "recorrência simples" — a estrutura
// (recurrence_type, recurrence_source_task_id) já existia, mas nunca era
// usada para gerar a próxima ocorrência, só para rotular a tarefa na UI.
//
// Decisões de negócio tomadas aqui, documentadas em docs/DECISIONS.md
// (sem definição explícita do proprietário sobre estes pontos — revisar
// se o comportamento real esperado for diferente):
// 1. Data de referência da série = recurrence_anchor_date (coluna gerada,
//    coalesce(publish_date, capture_date, production_deadline)).
// 2. A próxima ocorrência é gerada quando a data de referência calculada
//    (anchor da última ocorrência + intervalo) já chegou ou passou — sem
//    antecedência extra. Rodar o job diariamente cobre isso com no máximo
//    1 dia de atraso.
// 3. "Desativar recorrência" = editar recurrence_type da ÚLTIMA
//    ocorrência da série para NONE (tela já existente,
//    task-edit-form.tsx) — nenhuma coluna nova precisa disso.
// 4. A nova ocorrência começa na primeira etapa ativa do Kanban (por
//    position) — nunca herda a etapa da ocorrência anterior (que pode
//    estar em "Publicado").
// 5. drive_links nunca é herdado (são da ocorrência anterior, não da
//    nova).
// 6. Tarefas já concluídas/arquivadas nunca são alteradas — este módulo
//    só faz INSERT, nunca UPDATE em uma tarefa existente.
const RECURRENCE_INTERVAL_DAYS: Record<"WEEKLY" | "BIWEEKLY", number> = {
  WEEKLY: 7,
  BIWEEKLY: 14,
};

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function addOneMonth(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + 1);
  // Preserva o dia quando o mês de destino não existe (ex.: 31/01 -> 28 ou
  // 29/02) — new Date ajusta automaticamente ao estourar o mês
  // (setUTCMonth corrige para o último dia válido nesse caso).
  if (d.getUTCDate() !== day && day > 28) {
    d.setUTCDate(0); // último dia do mês anterior ao que "vazou"
  }
  return d.toISOString().slice(0, 10);
}

function nextAnchorDate(anchor: string, recurrenceType: "WEEKLY" | "BIWEEKLY" | "MONTHLY"): string {
  if (recurrenceType === "MONTHLY") return addOneMonth(anchor);
  return addDays(anchor, RECURRENCE_INTERVAL_DAYS[recurrenceType]);
}

function shiftDateBySameAmount(original: string, originalAnchor: string, newAnchor: string): string {
  // Desloca uma data (production_deadline/capture_date/publish_date) pelo
  // mesmo número de dias entre originalAnchor e newAnchor — preserva o
  // espaçamento relativo entre as três datas da tarefa (ex.: captação 5
  // dias antes da publicação continua 5 dias antes na próxima ocorrência).
  const diffMs = new Date(`${newAnchor}T00:00:00Z`).getTime() - new Date(`${originalAnchor}T00:00:00Z`).getTime();
  const diffDays = Math.round(diffMs / 86_400_000);
  return addDays(original, diffDays);
}

function pickLatestOccurrencePerSeries(tasks: ProductionTask[]): Map<string, ProductionTask> {
  const latestBySeriesRoot = new Map<string, ProductionTask>();
  for (const task of tasks) {
    const seriesRootId = task.recurrence_source_task_id ?? task.id;
    const current = latestBySeriesRoot.get(seriesRootId);
    if (!current || (task.recurrence_anchor_date ?? "") > (current.recurrence_anchor_date ?? "")) {
      latestBySeriesRoot.set(seriesRootId, task);
    }
  }
  return latestBySeriesRoot;
}

export interface RecurrenceGenerationOrgResult {
  organizationId: string;
  created: number;
  error: string | null;
}

// Varredura entre TODAS as organizações, usada exclusivamente pelo job
// periódico (app/api/jobs/production-recurrence) — mesmo padrão de
// isolamento de falha por organização de
// generateFinancialRecordsForAllOrganizations (lib/finance/mutations.ts).
export async function generateRecurringProductionTasksForAllOrganizations(): Promise<RecurrenceGenerationOrgResult[]> {
  const admin = createAdminClient();

  const { data: organizations, error: orgsError } = await admin.from("organizations").select("id, timezone");
  if (orgsError) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar organizações para geração de recorrências.", orgsError);
  }

  const results: RecurrenceGenerationOrgResult[] = [];
  for (const org of organizations ?? []) {
    try {
      const created = await generateRecurringProductionTasksForOrganization(org.id, org.timezone ?? "America/Sao_Paulo");
      results.push({ organizationId: org.id, created, error: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha desconhecida.";
      results.push({ organizationId: org.id, created: 0, error: message });
    }
  }
  return results;
}

async function generateRecurringProductionTasksForOrganization(organizationId: string, timezone: string): Promise<number> {
  const admin = createAdminClient();
  const today = dateInTimezone(timezone);

  // Candidatas: raiz com recorrência ativa OU qualquer tarefa já gerada
  // (recurrence_source_task_id preenchido) — precisamos de todas para achar
  // a ÚLTIMA ocorrência de cada série, mesmo que a raiz já tenha
  // recurrence_type = NONE (série desativada só na ocorrência mais
  // recente, não necessariamente na raiz).
  const { data: candidates, error } = await admin
    .from("production_tasks")
    .select("*")
    .eq("organization_id", organizationId)
    .or("recurrence_type.neq.NONE,recurrence_source_task_id.not.is.null");
  if (error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar tarefas recorrentes.", error);
  }
  if (!candidates || candidates.length === 0) return 0;

  const latestBySeriesRoot = pickLatestOccurrencePerSeries(candidates);

  const { data: firstStage } = await admin
    .from("production_stages")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("active", true)
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!firstStage) return 0; // sem etapa ativa, não há onde colocar a nova tarefa

  const rows: TablesInsert<"production_tasks">[] = [];
  for (const [seriesRootId, latest] of latestBySeriesRoot) {
    if (latest.recurrence_type === "NONE") continue; // recorrência desativada nesta série
    if (!latest.recurrence_anchor_date) continue; // sem nenhuma data, não há como calcular a próxima

    const nextAnchor = nextAnchorDate(latest.recurrence_anchor_date, latest.recurrence_type);
    if (nextAnchor > today) continue; // ainda não chegou a vez desta série

    rows.push({
      organization_id: organizationId,
      client_id: latest.client_id,
      stage_id: firstStage.id,
      responsible_profile_id: latest.responsible_profile_id,
      title: latest.title,
      description: latest.description,
      script: latest.script,
      content_type: latest.content_type,
      priority: latest.priority,
      production_deadline: latest.production_deadline
        ? shiftDateBySameAmount(latest.production_deadline, latest.recurrence_anchor_date, nextAnchor)
        : null,
      capture_date: latest.capture_date
        ? shiftDateBySameAmount(latest.capture_date, latest.recurrence_anchor_date, nextAnchor)
        : null,
      publish_date: latest.publish_date
        ? shiftDateBySameAmount(latest.publish_date, latest.recurrence_anchor_date, nextAnchor)
        : null,
      drive_links: [],
      recurrence_type: latest.recurrence_type,
      recurrence_source_task_id: seriesRootId,
    });
  }

  if (rows.length === 0) return 0;

  // ignoreDuplicates sobre o índice único parcial
  // (recurrence_source_task_id, recurrence_anchor_date) — proteção real
  // contra concorrência: duas execuções simultâneas do job podem calcular
  // a mesma "próxima ocorrência" para a mesma série, mas só uma consegue
  // inserir; a outra é silenciosamente ignorada aqui (nunca um erro).
  const { data: inserted, error: insertError } = await admin
    .from("production_tasks")
    .upsert(rows, { onConflict: "recurrence_source_task_id,recurrence_anchor_date", ignoreDuplicates: true })
    .select("id");
  if (insertError) {
    throw new AppError("DATABASE_ERROR", "Falha ao gerar tarefas recorrentes de produção.", insertError);
  }
  return inserted?.length ?? 0;
}
