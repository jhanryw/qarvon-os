// Derivações determinísticas do dashboard de aquisição. Única fonte das razões
// (Forms e Cockpit usam estas funções). Indisponível = null, nunca zero.
export interface AcqRow {
  key: string; sessions: number; identified: number; completed: number; incomplete_leads: number; qualified: number; disqualified: number;
  abandoned: number; in_progress: number; schedule_clicks: number; leads: number; scheduled: number; attended: number; no_show: number;
  cancelled: number; rescheduled: number; proposals_sent: number; won: number; mrr: string | null; sold: string | null; sold_n: number;
  clients: string[]; spend: string | null; spend_mixed_currency: boolean; unmatched_campaign_sessions: number;
}

export interface Derived {
  spend: number | null; mrr: number | null; cpl: number | null; costPerQualified: number | null; costPerScheduled: number | null;
  costPerAttended: number | null; cacMedia: number | null; avgTicket: number | null; completionRate: number | null; qualificationRate: number | null;
  spendNote: string | null;
}

const num = (v: string | null): number | null => (v === null ? null : Number(v));
export function ratio(numerator: number | null, denominator: number): number | null {
  if (numerator === null || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100) / 100;
}
export function pct(n: number, d: number): number | null { return d > 0 ? Math.round((n / d) * 1000) / 10 : null; }

export function derive(row: AcqRow): Derived {
  const spend = num(row.spend);
  const note = row.spend_mixed_currency ? "Moedas diferentes: gasto indisponível."
    : spend === null ? "Sem campanha vinculada a este recorte (gasto indisponível)."
    : row.unmatched_campaign_sessions > 0 ? `${row.unmatched_campaign_sessions} sessão(ões) com campanha sem vínculo: gasto parcial.` : null;
  return {
    spend, mrr: num(row.mrr),
    cpl: ratio(spend, row.identified), costPerQualified: ratio(spend, row.qualified), costPerScheduled: ratio(spend, row.scheduled),
    costPerAttended: ratio(spend, row.attended), cacMedia: ratio(spend, row.won),
    avgTicket: row.sold_n > 0 ? ratio(num(row.sold), row.sold_n) : null,
    completionRate: pct(row.completed, row.sessions), qualificationRate: pct(row.qualified, row.completed),
    spendNote: note,
  };
}

export interface Filters { from: string; to: string; form?: string; version?: string; macro?: string; sub?: string; source?: string; campaign?: string; adset?: string; ad?: string }
export const GROUPS = ["total", "form", "version", "macro", "sub", "specialty", "campaign", "adset", "ad", "source"] as const;
export type Group = (typeof GROUPS)[number];

export function defaultRange(days = 30): { from: string; to: string } {
  const now = Date.now();
  return { from: new Date(now - (days - 1) * 86_400_000).toISOString().slice(0, 10), to: new Date(now).toISOString().slice(0, 10) };
}
