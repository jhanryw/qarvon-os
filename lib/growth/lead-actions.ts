"use server";

import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { listLeadSimulations, type LeadSimulationSummary } from "@/lib/growth/queries";

// Somente leitura (a permissão "growth" é exigida em listLeadSimulations). Não altera qualificação, etapa nem dados do lead.
export async function listLeadSimulationsAction(leadId: string): Promise<{ status: "success" | "error"; items?: LeadSimulationSummary[] }> {
  try {
    return { status: "success", items: await listLeadSimulations(z.string().uuid().parse(leadId)) };
  } catch {
    return { status: "error" };
  }
}

export interface LeadCalcSession { id: string; startedAt: string; niche: string | null; company: string | null; mode: string | null; investment: number | null; contracted: number | null; crmStatus: string; promotional: boolean | null; scheduleClicked: boolean }
// Simulações feitas na calculadora pública por este lead (somente leitura; não altera qualificação nem etapa).
export async function listLeadCalcSessionsAction(leadId: string): Promise<{ status: "success" | "error"; items?: LeadCalcSession[] }> {
  try {
    await requirePermission("crm");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
    const db = (await createClient()) as any;
    const { data } = await db.from("calc_sessions").select("id, started_at, niche, company, mode, results, crm_status, consent_promotional, schedule_clicked_at").eq("lead_id", z.string().uuid().parse(leadId)).order("started_at", { ascending: false }).limit(10);
    return { status: "success", items: ((data ?? []) as Array<{ id: string; started_at: string; niche: string | null; company: string | null; mode: string | null; results: { BASE?: { mediaInvestment: number | null; contractedRevenue: number | null } } | null; crm_status: string; consent_promotional: boolean | null; schedule_clicked_at: string | null }>).map((s) => ({ id: s.id, startedAt: s.started_at, niche: s.niche, company: s.company, mode: s.mode,
      investment: s.results?.BASE?.mediaInvestment ?? null, contracted: s.results?.BASE?.contractedRevenue ?? null, crmStatus: s.crm_status, promotional: s.consent_promotional, scheduleClicked: !!s.schedule_clicked_at })) };
  } catch {
    return { status: "error" };
  }
}
