// Relatório diário: snapshot imutável (referências vigentes incluídas). Recalcular só por ação explícita.
import { summarize, type Evaluation } from "@/lib/performance/engine";
import type { Db } from "@/lib/performance/load";
import { AppError } from "@/lib/errors";

export interface BudgetLine { clientName: string; accountName: string; message: string }
export interface ReportData extends Evaluation { summary: ReturnType<typeof summarize>; budget?: BudgetLine[] }
export const buildReportData = (e: Evaluation, budget?: BudgetLine[]): ReportData => ({ ...e, summary: summarize(e), ...(budget ? { budget } : {}) });
export const reportStatus = (e: Evaluation) => (e.accounts.every((a) => a.fresh) ? "COMPLETE" : "INCOMPLETE");

export function localTime(timezone: string, now: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

// Gera no horário configurado; um relatório incompleto ganha nova revisão quando os dados completam.
export function shouldGenerate(latest: { status: string } | null, status: string, time: string, reportTime: string): boolean {
  if (time < reportTime) return false;
  return !latest || (latest.status === "INCOMPLETE" && status === "COMPLETE");
}

export async function saveReport(db: Db, organizationId: string, date: string, evaluation: Evaluation, revision: number, reevaluation: boolean, budget?: BudgetLine[]): Promise<void> {
  const { error } = await db.from("performance_reports").insert({
    organization_id: organizationId, report_date: date, revision, status: reportStatus(evaluation), reevaluation, data: buildReportData(evaluation, budget),
  });
  // 23505: outra execução gravou a mesma revisão — não duplica
  if (error && error.code !== "23505") throw new AppError("DATABASE_ERROR", "Falha ao gravar o relatório.", error);
}

export async function latestRevision(db: Db, organizationId: string, date: string): Promise<{ revision: number; status: string } | null> {
  const { data, error } = await db.from("performance_reports").select("revision, status").eq("organization_id", organizationId).eq("report_date", date).order("revision", { ascending: false }).limit(1);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar relatórios.", error);
  return data?.[0] ?? null;
}
