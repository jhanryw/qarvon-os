import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/require-permission";
import { AppError } from "@/lib/errors";
import { getClientFinance } from "@/lib/finance/client-finance";
import { sumMoney } from "@/lib/finance/calculations";
import type { AcqRow, Filters, Group } from "@/lib/public-forms/analytics";

export const INACTIVITY_HOURS = 24; // janela de inatividade: sessão incompleta parada há mais que isto é abandono

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs novas fora de types/database.ts
const db = async () => (await createClient()) as any;

export async function getAcquisition(f: Filters, group: Group = "total"): Promise<AcqRow[]> {
  await requirePermission("forms.manage");
  const { data, error } = await (await db()).rpc("forms_acquisition", {
    p_from: f.from, p_to: f.to, p_form: f.form || null, p_version: f.version || null, p_macro: f.macro || null, p_sub: f.sub || null,
    p_source: f.source || null, p_campaign: f.campaign || null, p_adset: f.adset || null, p_ad: f.ad || null, p_group: group, p_inactivity_hours: INACTIVITY_HOURS,
  });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar a aquisição.", error);
  return (data ?? []) as AcqRow[];
}

export interface QuestionFunnel {
  totals: { sessions: number; completed: number; qualified: number; disqualified: number; abandoned: number; in_progress: number };
  reasons: Record<string, number>;
  questions: Array<{ index: number; id: string; question: string; type: string; reached: number; answered: number; abandoned_here: number; distribution: Record<string, number> | null }>;
}
export async function getQuestionFunnel(versionId: string, from: string, to: string): Promise<QuestionFunnel> {
  await requirePermission("forms.manage");
  const { data, error } = await (await db()).rpc("forms_question_funnel", { p_version: versionId, p_from: from, p_to: to, p_inactivity_hours: INACTIVITY_HOURS });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar o funil por pergunta.", error);
  return data as QuestionFunnel;
}

// Receita recebida e LTV realizado dos clientes adquiridos: reutiliza as regras do
// financeiro (getClientFinance), sem fórmula própria. Limite de clientes por consulta.
const MAX_CLIENTS = 25;
export async function getAcquiredClientsFinance(clientIds: string[]): Promise<{ received: number | null; ltv: number | null; note: string | null }> {
  const ids = [...new Set(clientIds)];
  if (ids.length === 0) return { received: null, ltv: null, note: "Nenhum cliente conquistado no recorte." };
  if (ids.length > MAX_CLIENTS) return { received: null, ltv: null, note: `Mais de ${MAX_CLIENTS} clientes: refine o recorte.` };
  const fin = await Promise.all(ids.map((id) => getClientFinance(id, null)));
  return { received: sumMoney(fin.map((x) => x.received)), ltv: sumMoney(fin.map((x) => x.ltv.total)), note: null };
}

// Resumo para o Cockpit: mesmas funções, mesmo recorte.
export async function getAcquisitionSummary(range: { from: string; to: string }) {
  const [total, byMacro] = await Promise.all([getAcquisition({ ...range }, "total"), getAcquisition({ ...range }, "macro")]);
  return { total: total[0] ?? null, byMacro };
}

export interface SchedulingFunnel { completed: number; forwarded: number; opened: number; booked: number; confirmed: number; abandoned_before_open: number; abandoned_after_open: number }
/** Funil do agendamento nativo. Falha/migration ausente ⇒ null (indisponível), nunca zero. */
export async function getSchedulingFunnel(f: Filters): Promise<SchedulingFunnel | null> {
  await requirePermission("forms.manage");
  const { data, error } = await (await db()).rpc("forms_scheduling_funnel", { p_from: f.from, p_to: f.to, p_form: f.form || null, p_version: f.version || null, p_source: f.source || null });
  return error ? null : (data as SchedulingFunnel);
}
